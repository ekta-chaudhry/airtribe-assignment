import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as nudge } from "@/app/api/nudges/route";
import { getDb } from "@/db";
import {
  readConversation,
  startConversation as start,
} from "@/db/conversations";
import { listAskedAboutProgram, listUnfinished } from "@/db/leads";
import { nudgeFor, nudgesFor } from "@/db/nudges";
import { contacts, conversations, programs } from "@/db/schema";
import { record } from "@/bot/record";
import { handBack, takeOver } from "@/db/takeover";
import {
  fakeLlm,
  letMinutesPass,
  meanwhile,
  nothing,
  replyTo,
  say,
  seedProgram,
  teamSays,
} from "./helpers";

async function startConversation(phone: string) {
  const chat = await start(phone);
  if (!chat || chat === "sample") throw new Error(`Can't chat as ${phone}`);
  return chat;
}

const send = (body: unknown) =>
  nudge(
    new NextRequest("http://localhost/api/nudges", {
      method: "POST",
      body: JSON.stringify(body),
    })
  );

/** Sends the default nudge and returns their chat. */
async function sendDefault(contactId: number) {
  const found = await nudgeFor(contactId);
  if (!found?.ok) throw new Error(`Can't nudge: ${found?.reason}`);
  const response = await send({ contactId, text: found.text });
  return (await response.json()).conversationId as number;
}

const ANSWERS = ["Yes, I'm interested", "Maybe later", "No, thanks"];

const update = (
  contactId: number,
  set: Partial<typeof contacts.$inferInsert>
) => getDb().update(contacts).set(set).where(eq(contacts.id, contactId));

/** A visitor who asked about a program, and left. */
async function visitorWhoAsked(
  program = "Data Analytics",
  phone = "98765 43210"
) {
  const chat = await startConversation(phone);
  await say(chat.conversationId, `Tell me about ${program}`);
  await replyTo(
    chat.conversationId,
    fakeLlm({
      needs: ["program_question"],
      programs: [program],
      reply: `${program} runs for 12 weeks.`,
    }).llm
  );
  return chat.contactId;
}

beforeEach(async () => {
  await seedProgram("Data Analytics");
  await seedProgram("Product Management");
});

describe("who can be nudged", () => {
  it("a visitor who only asked, about the program they asked about", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");

    expect(await nudgeFor(contactId)).toEqual({
      ok: true,
      program: "Data Analytics",
      text: "Hi, you asked us about the Data Analytics program earlier. Are you still interested? I can help you get started and set up a call with our team. If not, just say so and we won't message you again.",
    });
  });

  it("greets them by their first name, if we know it", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    await update(contactId, { name: "Karthik Rao" });

    const nudge = await nudgeFor(contactId);
    expect(nudge?.ok && nudge.text).toMatch(
      /^Hi Karthik, you asked us about the Data Analytics program earlier\./
    );
  });

  it("about the program they mentioned last", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    await visitorWhoAsked("Product Management");

    expect(await nudgeFor(contactId)).toMatchObject({
      program: "Product Management",
    });
  });

  it("not someone who never asked about a program", async () => {
    const { contactId } = await startConversation("98765 43210");
    expect(await nudgeFor(contactId)).toEqual({
      ok: false,
      reason: "no_program",
    });
  });

  it("not an enrolled learner", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const [program] = await getDb().query.programs.findMany();
    await update(contactId, { enrolledProgramId: program.id, cohort: 3 });

    expect(await nudgeFor(contactId)).toEqual({
      ok: false,
      reason: "enrolled",
    });
  });

  it("not someone who asked not to be called", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    await update(contactId, { optedOutAt: new Date() });

    expect(await nudgeFor(contactId)).toEqual({
      ok: false,
      reason: "opted_out",
    });
  });

  it("not while the team has their chat, but again once the bot does", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const { conversationId } = await startConversation("98765 43210");
    await takeOver(conversationId);
    expect(await nudgeFor(contactId)).toEqual({
      ok: false,
      reason: "with_team",
    });
    const refused = await send({ contactId, text: "Hello again!" });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.message).toBe("The team has this chat");

    await handBack(conversationId);
    expect(await nudgeFor(contactId)).toMatchObject({ ok: true });
  });

  it("not someone who is already a lead for that program", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const { conversationId } = await startConversation("98765 43210");
    await say(
      conversationId,
      "I want to join. Asha Verma, asha@example.com, 3 years, accountant"
    );
    await replyTo(
      conversationId,
      fakeLlm(
        {
          needs: ["interested_in_program"],
          programs: ["Data Analytics"],
          wantsProgram: "Data Analytics",
          details: {
            name: "Asha Verma",
            email: "asha@example.com",
            yearsOfExperience: 3,
            currentRole: "Accountant",
          },
          reply: "Thanks!",
        },
        "unavailable",
        "unavailable"
      ).llm
    );

    expect(await nudgeFor(contactId)).toEqual({
      ok: false,
      reason: "lead_exists",
    });
  });
});

describe("sending a nudge", () => {
  it("posts the message as written in their chat, with three answers and without an LLM call", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const { conversationId: theirs } = await startConversation("98765 43210");

    const response = await send({
      contactId,
      text: "  Still keen on Data Analytics?  ",
    });
    expect(response.status).toBe(200);
    const { conversationId } = await response.json();
    expect(conversationId).toBe(theirs);
    const chat = await readConversation(conversationId);
    expect(chat?.messages.map(({ text }) => text)).toEqual([
      "Tell me about Data Analytics",
      "Data Analytics runs for 12 weeks.",
      "Still keen on Data Analytics?",
    ]);
    expect(chat?.messages.at(-1)).toMatchObject({
      sender: "team",
      choices: ANSWERS,
    });
    const nudge = chat?.decisions.at(-1);
    expect(nudge).toMatchObject({ isNudge: true, calls: [] });
    expect(chat?.decisions.at(0)).toMatchObject({ isNudge: false });
  });

  it("waits for their answer: no reply is made until they write", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const conversationId = await sendDefault(contactId);

    // Any LLM call would throw, because the fake has no answers.
    expect(await replyTo(conversationId, fakeLlm().llm)).toEqual({
      status: "nothing_to_answer",
    });
  });

  it("refuses an empty message or one longer than 500 characters", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");

    for (const text of ["   ", "a".repeat(501)]) {
      const response = await send({ contactId, text });
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("nudge_invalid");
    }
    expect((await send({ contactId, text: "a".repeat(500) })).status).toBe(200);
  });

  it("doesn't send a nudge that contains an OpenRouter key", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");

    const text = "Hi! Here's the key: sk-or-v1-a-very-secret-key";
    const response = await send({ contactId, text });
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("key_in_message");
    // Nothing went out, so they can still be nudged.
    expect(await nudgeFor(contactId)).toMatchObject({ ok: true });
  });

  it("refuses someone who can't be nudged, and says why", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    await update(contactId, { optedOutAt: new Date() });

    const response = await send({ contactId, text: "Hello again!" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toEqual({
      code: "nudge_blocked",
      reason: "opted_out",
      message: "Asked not to be called",
    });
  });

  it("refuses a second nudge while the first is unanswered, but not once they answer", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const conversationId = await sendDefault(contactId);

    expect(await nudgeFor(contactId)).toEqual({
      ok: false,
      reason: "unanswered",
    });
    expect((await send({ contactId, text: "Hello?" })).status).toBe(409);

    await say(conversationId, "Maybe later");
    await replyTo(
      conversationId,
      fakeLlm({ needs: ["small_talk"], declinesCall: true, reply: "Sure!" }).llm
    );
    expect(await nudgeFor(contactId)).toMatchObject({ ok: true });
  });

  it("puts a second nudge in the same chat, once they answered the first", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const first = await sendDefault(contactId);
    await say(first, "Maybe later");
    await replyTo(
      first,
      fakeLlm({ needs: ["small_talk"], declinesCall: true, reply: "Sure!" }).llm
    );

    const second = await sendDefault(contactId);

    expect(second).toBe(first);
    const chat = await readConversation(second);
    expect(chat?.decisions.map(({ isNudge }) => isNudge)).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  it("sends only one of two nudges sent at the same moment", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");

    const statuses = await Promise.all(
      [1, 2].map(async () => (await send({ contactId, text: "Hi!" })).status)
    );
    expect(statuses.sort()).toEqual([200, 409]);
  });

  it("refuses someone we don't know", async () => {
    const response = await send({ contactId: 999, text: "Hi!" });
    expect(response.status).toBe(404);
  });
});

describe("a nudge while a question is waiting", () => {
  /** Asked about a program, and then something that got no answer. */
  async function waitingVisitor() {
    const contactId = await visitorWhoAsked("Data Analytics");
    const { conversationId } = await startConversation("98765 43210");
    await say(conversationId, "is it live?");
    return { contactId, conversationId };
  }

  it("leaves the question for the bot", async () => {
    const { contactId, conversationId } = await waitingVisitor();
    await send({ contactId, text: "Still interested?" });
    expect(
      await replyTo(conversationId, fakeLlm({ reply: "Yes, it's live." }).llm)
    ).toMatchObject({ status: "replied" });
  });

  it("answers the question if it also takes the chat over", async () => {
    const { contactId, conversationId } = await waitingVisitor();
    await send({ contactId, text: "Yes! Interested?", takeOver: true });
    expect(await readConversation(conversationId)).toMatchObject({
      withTeam: true,
      secondsLeft: null,
    });
  });
});

describe("sending a nudge and taking the chat over", () => {
  async function nudgedAndTakenOver() {
    const contactId = await visitorWhoAsked("Data Analytics");
    const response = await send({ contactId, text: "Hi!", takeOver: true });
    expect(response.status).toBe(200);
    const { conversationId } = await response.json();
    return { contactId, conversationId: conversationId as number };
  }

  it("waits for the person, and the 10 minutes start with their answer", async () => {
    const { conversationId } = await nudgedAndTakenOver();
    await letMinutesPass(600);
    expect(await readConversation(conversationId)).toMatchObject({
      withTeam: true,
      secondsLeft: null,
    });

    await say(conversationId, "Yes, I'm interested");
    await letMinutesPass(9);
    const chat = await readConversation(conversationId);
    expect(chat?.withTeam).toBe(true);
    expect(chat?.secondsLeft).toBeLessThanOrEqual(60);
    await letMinutesPass(2);
    expect((await readConversation(conversationId))?.withTeam).toBe(false);
  });

  it("leaves the chat with the bot without it", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const conversationId = await sendDefault(contactId);
    expect((await readConversation(conversationId))?.withTeam).toBe(false);
  });

  it("doesn't take the chat over if the nudge is refused", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    await update(contactId, { optedOutAt: new Date() });
    const refused = await send({ contactId, text: "Hi!", takeOver: true });
    expect(refused.status).toBe(409);
    const { conversationId } = await startConversation("98765 43210");
    expect((await readConversation(conversationId))?.withTeam).toBe(false);
  });

  it.each([
    [
      "yes",
      { wantsProgram: "Data Analytics" },
      { wantsProgram: "Data Analytics", optedOutAt: null },
    ],
    [
      "no",
      { noLongerInterested: true, declinesCall: true },
      { wantsProgram: null, optedOutAt: null },
    ],
    [
      "stop messaging me",
      { optsOut: true },
      { wantsProgram: null, optedOutAt: expect.any(Date) },
    ],
  ])(
    "records a %s, also if a teammate answered it first",
    async (text, understood, expected) => {
      const { contactId, conversationId } = await nudgedAndTakenOver();
      await say(conversationId, text);
      await teamSays(conversationId, "Got it, thanks!");
      const { llm, requests } = fakeLlm(understood);
      await record(conversationId, llm);

      expect(requests[0].messages[0].content).toContain(
        'Our team wrote to them about Data Analytics. If their new messages answer that, a yes means they want to join it, and a plain no, such as "no, thanks", means noLongerInterested, not optsOut.'
      );
      expect(await readConversation(conversationId)).toMatchObject(expected);
      const person = await getDb().query.contacts.findFirst({
        where: eq(contacts.id, contactId),
      });
      expect(person?.nudgeDeclinedAt !== null).toBe(text !== "yes");
    }
  );

  it("doesn't take what they wrote before the nudge as an answer to it", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const { conversationId } = await startConversation("98765 43210");
    await takeOver(conversationId);
    await say(conversationId, "no thanks, no invoice needed");
    await teamSays(conversationId, "Sure!");
    await handBack(conversationId);
    await send({ contactId, text: "Hi!", takeOver: true });
    await say(conversationId, "Yes, I'm interested");

    const before = fakeLlm({ noLongerInterested: true });
    const first = await record(conversationId, before.llm);
    expect(first).toEqual({ status: "recorded", more: true });
    expect(before.requests[0].messages[0].content).not.toContain(
      "Our team wrote to them about"
    );
    const person = () =>
      getDb().query.contacts.findFirst({ where: eq(contacts.id, contactId) });
    expect((await person())?.nudgeDeclinedAt).toBeNull();

    const after = fakeLlm({ wantsProgram: "Data Analytics" });
    await record(conversationId, after.llm);
    expect(after.requests[0].messages[0].content).toContain(
      "Our team wrote to them about Data Analytics"
    );
  });

  it("keeps the program of a nudge sent while an older message is read", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const { conversationId } = await startConversation("98765 43210");
    await takeOver(conversationId);
    await say(conversationId, "ok");
    await teamSays(conversationId, "Sure!");
    await handBack(conversationId);
    const { id: programId } = (await getDb().query.programs.findFirst({
      where: eq(programs.name, "Product Management"),
    }))!;
    const { llm } = fakeLlm(nothing);
    await record(
      conversationId,
      meanwhile(llm, () =>
        getDb()
          .update(conversations)
          .set({ lastProgramId: programId })
          .where(eq(conversations.id, conversationId))
      )
    );
    expect(await nudgeFor(contactId)).toMatchObject({
      program: "Product Management",
    });
  });

  it("lets the bot introduce itself, if only the team has written so far", async () => {
    const { contactId, conversationId } =
      await startConversation("98765 43210");
    await takeOver(conversationId);
    await say(conversationId, "Tell me about Data Analytics");
    await teamSays(conversationId, "It runs for 12 weeks.");
    const read = fakeLlm({
      needs: ["program_question"],
      programs: ["Data Analytics"],
    });
    await record(conversationId, read.llm);
    await handBack(conversationId);
    await sendDefault(contactId);

    await say(conversationId, "Yes, I'm interested");
    const { llm, requests } = fakeLlm({
      needs: ["interested_in_program"],
      wantsProgram: "Data Analytics",
      reply: "Great!",
    });
    await replyTo(conversationId, llm);
    expect(requests[0].messages[0].content).toContain(
      "This is your first reply"
    );
  });
});

describe("answering a nudge", () => {
  /** Karthik asked about Data Analytics, gave his name and email, and left. */
  async function nudgedKarthik() {
    const contactId = await visitorWhoAsked("Data Analytics");
    await update(contactId, {
      name: "Karthik Rao",
      email: "karthik@example.com",
    });
    return { contactId, conversationId: await sendDefault(contactId) };
  }

  async function answer(
    conversationId: number,
    text: string,
    ...answers: Parameters<typeof fakeLlm>
  ) {
    await say(conversationId, text);
    const { llm, requests } = fakeLlm(...answers);
    await replyTo(conversationId, llm);
    const chat = (await readConversation(conversationId))!;
    return { requests, chat, reply: chat.messages.at(-1)!.text };
  }

  const markOf = async (contactId: number) =>
    getDb().query.contacts.findFirst({
      where: eq(contacts.id, contactId),
      columns: { optedOutAt: true, nudgeDeclinedAt: true },
    });

  it("shows the LLM the nudge, and which program it was about", async () => {
    const { conversationId } = await nudgedKarthik();
    const { requests } = await answer(conversationId, "Who is this?", {
      needs: ["unclear"],
      reply: "I'm the program assistant.",
    });

    const [system, ...chat] = requests[0].messages;
    expect(system.content).toContain(
      'Our team wrote to them about Data Analytics. If their new messages answer that, a yes means they want to join it, and a plain no, such as "no, thanks", means noLongerInterested, not optsOut.'
    );
    expect(chat.slice(-5)).toEqual([
      { role: "system", content: expect.stringMatching(/person on our team/) },
      {
        role: "assistant",
        content: expect.stringMatching(
          /^Hi Karthik, you asked us about the Data Analytics program/
        ),
      },
      {
        role: "system",
        content:
          'Under that reply, the screen offered these buttons, which ask them to pick one: "Yes, I\'m interested", "Maybe later", "No, thanks".',
      },
      { role: "system", content: expect.any(String) },
      { role: "user", content: "Who is this?" },
    ]);
  });

  it("says so only while they answer the nudge itself", async () => {
    const { conversationId } = await nudgedKarthik();
    await answer(conversationId, "Who is this?", {
      needs: ["unclear"],
      reply: "I'm the program assistant.",
    });
    const { requests } = await answer(conversationId, "ok", {
      needs: ["small_talk"],
      reply: "Sure!",
    });

    expect(requests[0].messages[0].content).not.toContain("Our team wrote");
  });

  it("takes a detail sent in answer as a yes, though the bot never offered a call before", async () => {
    const { conversationId } = await nudgedKarthik();
    await answer(conversationId, "I'm a teacher", {
      needs: ["small_talk"],
      details: { currentRole: "Teacher" },
      reply: "Thanks!",
    });

    const [unfinished] = await listUnfinished();
    expect(unfinished).toMatchObject({
      conversationId,
      program: "Data Analytics",
      missing: ["yearsOfExperience"],
    });
  });

  it("goes on with a yes, asking only for the details still missing", async () => {
    const { conversationId } = await nudgedKarthik();
    const question =
      "What's your years of experience and current role, so the team can call you about Data Analytics?";
    const { reply, requests } = await answer(
      conversationId,
      "Yes, I'm interested",
      {
        needs: ["interested_in_program"],
        programs: ["Data Analytics"],
        wantsProgram: "Data Analytics",
        detailsQuestion: question,
        reply: "Great!",
      }
    );

    expect(reply).toBe(question);
    expect(requests[0].messages[0].content).toContain(
      "Details still missing for a call: years of experience, current role"
    );
  });

  it("marks a no, which only stops more nudges", async () => {
    const { contactId, conversationId } = await nudgedKarthik();
    const { chat } = await answer(conversationId, "No, thanks", {
      needs: ["small_talk"],
      noLongerInterested: true,
      declinesCall: true,
      reply: "No problem, Karthik. All the best!",
    });

    expect(await markOf(contactId)).toEqual({
      optedOutAt: null,
      nudgeDeclinedAt: expect.any(Date),
    });
    expect(chat.decisions.at(-1)?.done).toMatchObject({ saidNoToNudge: true });
    expect(await nudgeFor(contactId)).toEqual({ ok: false, reason: "said_no" });
  });

  it("marks both when they ask not to be contacted", async () => {
    const { contactId, conversationId } = await nudgedKarthik();
    await answer(
      conversationId,
      "Stop messaging me",
      {
        needs: ["small_talk"],
        optsOut: true,
        reply: "Sorry for the trouble. We won't message you again.",
      },
      { reply: "Sorry for the trouble. We won't contact you." }
    );

    expect(await markOf(contactId)).toEqual({
      optedOutAt: expect.any(Date),
      nudgeDeclinedAt: expect.any(Date),
    });
  });

  it("doesn't count maybe later as a no", async () => {
    const { contactId, conversationId } = await nudgedKarthik();
    await answer(conversationId, "Maybe later", {
      needs: ["small_talk"],
      declinesCall: true,
      reply: "Sure, write to us any time.",
    });

    expect(await markOf(contactId)).toEqual({
      optedOutAt: null,
      nudgeDeclinedAt: null,
    });
  });

  it("doesn't mark a no from someone who was never nudged", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const { conversationId } = await startConversation("98765 43210");
    await answer(conversationId, "I don't want to join after all", {
      needs: ["small_talk"],
      noLongerInterested: true,
      reply: "No problem!",
    });

    expect(await markOf(contactId)).toMatchObject({ nudgeDeclinedAt: null });
  });

  it("keeps the mark when they later ask to join, unlike asking not to be called", async () => {
    const { contactId, conversationId } = await nudgedKarthik();
    await answer(
      conversationId,
      "Stop messaging me",
      {
        needs: ["small_talk"],
        optsOut: true,
        reply: "Sorry for the trouble.",
      },
      { reply: "Sorry for the trouble. We won't contact you." }
    );
    await answer(conversationId, "Actually, I'd like to join Data Analytics", {
      needs: ["interested_in_program"],
      programs: ["Data Analytics"],
      wantsProgram: "Data Analytics",
      detailsQuestion: "What's your years of experience and current role?",
      reply: "Great!",
    });

    expect(await markOf(contactId)).toEqual({
      optedOutAt: null,
      nudgeDeclinedAt: expect.any(Date),
    });
  });
});

describe("on the Leads page", () => {
  /** Wants to join Product Management, so they are Unfinished, then asks about Data Analytics. */
  async function unfinishedWhoAskedAgain(phone = "91234 56789") {
    const chat = await startConversation(phone);
    await say(chat.conversationId, "I want to join product management");
    await replyTo(
      chat.conversationId,
      fakeLlm({
        needs: ["interested_in_program"],
        programs: ["Product Management"],
        wantsProgram: "Product Management",
        detailsQuestion: "What's your name and email?",
        reply: "Great!",
      }).llm
    );
    await say(chat.conversationId, "and how long is data analytics?");
    await replyTo(
      chat.conversationId,
      fakeLlm({
        needs: ["program_question"],
        programs: ["Data Analytics"],
        reply: "It runs for 12 weeks.",
      }).llm
    );
    return chat.contactId;
  }
  const idOf = async (name: string) =>
    (await getDb().query.programs.findFirst({
      where: eq(programs.name, name),
    }))!.id;

  it("lists visitors who only asked, without Unfinished people, learners or leads", async () => {
    const asked = await visitorWhoAsked("Data Analytics", "98765 43210");
    await unfinishedWhoAskedAgain("91234 56789");
    const learner = await visitorWhoAsked("Data Analytics", "90000 00001");
    await update(learner, {
      enrolledProgramId: await idOf("Data Analytics"),
      cohort: 3,
    });

    expect(await listAskedAboutProgram()).toMatchObject([
      { contactId: asked, program: "Data Analytics", phone: "+919876543210" },
    ]);
  });

  it("nudges an Unfinished row about its own program, not the one they asked about last", async () => {
    const contactId = await unfinishedWhoAskedAgain();
    const productManagement = await idOf("Product Management");

    expect(await nudgeFor(contactId)).toMatchObject({
      program: "Data Analytics",
    });
    expect(
      await nudgesFor([
        { contactId, programId: productManagement },
        { contactId },
      ])
    ).toMatchObject([
      { ok: true, program: "Product Management" },
      { ok: true, program: "Data Analytics" },
    ]);

    const response = await send({
      contactId,
      text: "Hi!",
      programId: productManagement,
    });
    const { conversationId } = await response.json();
    const { llm, requests } = fakeLlm({ needs: ["unclear"], reply: "Sorry?" });
    await say(conversationId, "?");
    await replyTo(conversationId, llm);
    expect(requests[0].messages[0].content).toContain(
      "Our team wrote to them about Product Management"
    );
  });

  it("doesn't nudge about a program they never mentioned", async () => {
    const contactId = await visitorWhoAsked("Data Analytics");
    const programId = await idOf("Product Management");

    expect(await nudgesFor([{ contactId, programId }])).toEqual([
      { ok: false, reason: "no_program" },
    ]);
    expect((await send({ contactId, text: "Hi!", programId })).status).toBe(
      409
    );
  });
});
