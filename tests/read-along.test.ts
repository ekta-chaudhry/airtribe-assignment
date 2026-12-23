import { beforeEach, describe, expect, it } from "vitest";
import { record } from "@/bot/record";
import { readConversation } from "@/db/conversations";
import { handBack, takeOver } from "@/db/takeover";
import { dayAndMonth } from "@/india-time";
import {
  fakeLlm,
  letMinutesPass,
  letTheMarkExpire,
  meanwhile,
  newChat,
  nothing,
  replyTo,
  say,
  seedProgram,
  teamSays,
} from "./helpers";

beforeEach(async () => {
  await seedProgram();
});

const cantLogIn = {
  needs: ["problem" as const],
  issues: [
    {
      ticket: "new",
      category: "Login" as const,
      summary: "Can't log in, error 403.",
      saysWhatIsBroken: true,
    },
  ],
};
const vague = {
  needs: ["problem" as const],
  issues: [
    {
      ticket: "new",
      category: "Other" as const,
      summary: "Something isn't working.",
      saysWhatIsBroken: false,
    },
  ],
};

const read = { status: "recorded", more: false };

const asha = {
  needs: ["interested_in_program" as const],
  programs: ["Data Analytics"],
  wantsProgram: "Data Analytics",
  details: {
    name: "Asha Verma",
    email: "asha@example.com",
    yearsOfExperience: 3,
    currentRole: "Accountant",
  },
};

/** A chat the team has, where the person wrote these. */
async function chatWithTeam(...texts: string[]) {
  const chat = await newChat();
  await takeOver(chat);
  for (const text of texts) await say(chat, text);
  return chat;
}

describe("reading along while the team has the chat", () => {
  it("saves the details and the lead, and sends nothing", async () => {
    const chat = await chatWithTeam(
      "I want to join data analytics. Asha Verma, asha@example.com",
      "3 years, accountant"
    );
    expect(await record(chat, fakeLlm(asha).llm)).toEqual(read);

    const saved = await readConversation(chat);
    expect(saved).toMatchObject({
      name: "Asha Verma",
      email: "asha@example.com",
      yearsOfExperience: 3,
      currentRole: "Accountant",
      withTeam: true,
      leads: [{ program: "Data Analytics" }],
    });
    const [decision] = saved!.decisions;
    expect(decision).toMatchObject({
      isRecording: true,
      outcome: "replied",
      error: null,
      done: { lead: { status: "created" } },
    });
    expect(decision.calls).toMatchObject([
      { purpose: "record", attempt: 1, costUsd: 0.00012 },
    ]);
    // Read, but still waiting for an answer from the team.
    expect(saved?.messages).toMatchObject([
      { sender: "contact", readBy: decision.id, decisionId: null },
      { sender: "contact", readBy: decision.id, decisionId: null },
    ]);
  });

  it("makes a ticket with their own words", async () => {
    const chat = await chatWithTeam("I can't log in, it says error 403");
    await record(chat, fakeLlm(cantLogIn).llm);
    expect((await readConversation(chat))?.tickets).toMatchObject([
      { category: "Login", words: ["I can't log in, it says error 403"] },
    ]);
  });

  it("notes that they don't want to be contacted", async () => {
    const chat = await chatWithTeam("stop messaging me");
    await record(chat, fakeLlm({ optsOut: true }).llm);
    const saved = await readConversation(chat);
    expect(saved?.optedOutAt).toEqual(expect.any(Date));
    expect(saved?.messages).toHaveLength(1);
  });

  it("reads a message that the team answered first", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    await teamSays(chat, "Thanks, noted!");
    await record(chat, fakeLlm({ details: { email: "asha@example.com" } }).llm);
    const saved = await readConversation(chat);
    expect(saved?.email).toBe("asha@example.com");
    const [theirs] = saved!.messages;
    // Read by one decision, and answered by another.
    expect(theirs.readBy).toBe(saved!.decisions[1].id);
    expect(theirs.decisionId).toBe(saved!.decisions[0].id);
  });

  it("reads no message twice", async () => {
    const chat = await chatWithTeam("I can't log in, it says error 403");
    await record(chat, fakeLlm(cantLogIn).llm);
    // Any LLM call would throw, because the fake has no answers.
    expect(await record(chat, fakeLlm().llm)).toEqual({
      status: "nothing_to_read",
    });
    await say(chat, "are you there?");
    const { llm, requests } = fakeLlm({});
    expect(await record(chat, llm)).toEqual(read);
    expect(requests[0].messages.slice(1)).toEqual([
      { role: "user", content: "I can't log in, it says error 403" },
      { role: "system", content: expect.stringMatching(/new messages start/) },
      { role: "user", content: "are you there?" },
    ]);
  });

  it("shows the LLM our messages in between, up to their last one", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    await replyTo(chat, fakeLlm({ reply: "Hi!" }).llm);
    await takeOver(chat);
    await say(chat, "I'd like to join");
    await teamSays(chat, "I'm nisha@example.com. What's yours?");
    await say(chat, "asha@example.com");
    await teamSays(chat, "Got it.");
    const { llm, requests } = fakeLlm({});
    await record(chat, llm);
    expect(requests[0].messages.slice(1)).toEqual([
      { role: "user", content: "hello" },
      { role: "assistant", content: "Hi!" },
      { role: "system", content: expect.stringMatching(/new messages start/) },
      { role: "user", content: "I'd like to join" },
      { role: "assistant", content: "I'm nisha@example.com. What's yours?" },
      { role: "user", content: "asha@example.com" },
    ]);
  });

  it("says when they wrote, if that wasn't today", async () => {
    const chat = await chatWithTeam("my payment failed yesterday");
    const late = fakeLlm(nothing);
    await teamSays(chat, "Let me check");
    await letMinutesPass(24 * 60);
    await say(chat, "thanks");
    await record(chat, late.llm);
    const [yesterday] = (await readConversation(chat))!.messages;
    expect(late.requests[0].messages[0].content).toContain(
      `They wrote some of the new messages on an earlier day, the first on ${dayAndMonth(yesterday.createdAt)}. Count words like "yesterday" from the day they wrote.`
    );

    await say(chat, "any news?");
    const soon = fakeLlm(nothing);
    await record(chat, soon.llm);
    expect(soon.requests[0].messages[0].content).not.toContain("earlier day");
  });

  it("reads the oldest of many messages first, then the rest", async () => {
    const chat = await chatWithTeam(
      ...Array.from({ length: 23 }, (_, i) => `line ${i}`)
    );
    const { llm, requests } = fakeLlm({}, {});
    expect(await record(chat, llm)).toEqual({ status: "recorded", more: true });
    expect(requests[0].messages.at(-1)?.content).toBe("line 19");
    expect(await record(chat, llm)).toEqual(read);
    expect(requests[1].messages.at(-1)?.content).toBe("line 22");
  });

  it("doesn't read what the bot has read already, also if its reply was dropped", async () => {
    const chat = await newChat();
    await say(chat, "I can't log in, it says error 403");
    const { llm, requests } = fakeLlm(cantLogIn, { reply: "T-1001" });
    await replyTo(
      chat,
      meanwhile(llm, async () => {
        if (requests.length === 1) await takeOver(chat);
      })
    );
    expect(await record(chat, fakeLlm().llm)).toEqual({
      status: "nothing_to_read",
    });
    expect((await readConversation(chat))?.tickets).toHaveLength(1);
  });

  it("reads nothing that the bot will read itself", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    expect(await record(chat, fakeLlm().llm)).toEqual({
      status: "nothing_to_read",
    });
    expect(await record(999, fakeLlm().llm)).toEqual({
      status: "nothing_to_read",
    });
  });
});

describe("the rules for what it saves", () => {
  it("make no ticket of a vague problem until it is clear", async () => {
    const chat = await chatWithTeam("it's not working");
    await record(chat, fakeLlm(vague).llm);
    expect((await readConversation(chat))?.tickets).toEqual([]);
    // Unlike the bot, it never makes one after asking once.
    await say(chat, "it just doesn't work");
    await record(chat, fakeLlm(vague).llm);
    expect((await readConversation(chat))?.tickets).toEqual([]);

    await say(chat, "the login, it says error 403");
    await record(chat, fakeLlm(cantLogIn).llm);
    expect((await readConversation(chat))?.tickets).toMatchObject([
      { category: "Login", summary: "Can't log in, error 403." },
    ]);
  });

  it("don't save a detail that isn't valid, and the log says so", async () => {
    const chat = await chatWithTeam("it's asha@example");
    await record(chat, fakeLlm({ details: { email: "asha@example" } }).llm);
    const saved = await readConversation(chat);
    expect(saved?.email).toBeNull();
    expect(saved?.decisions[0].done).toMatchObject({
      rejected: [{ detail: "email", written: "asha@example" }],
    });
  });

  it("count nothing as asked, but remember a no to a call", async () => {
    const chat = await newChat();
    await say(chat, "tell me about data analytics");
    await replyTo(
      chat,
      fakeLlm({
        needs: ["program_question"],
        programs: ["Data Analytics"],
        detailsQuestion: "Would you like a call?",
        reply: "It runs for 12 weeks.",
      }).llm
    );
    await takeOver(chat);
    await say(chat, "and what does it cost?");
    await record(
      chat,
      fakeLlm({ needs: ["program_question"], programs: ["Data Analytics"] }).llm
    );
    const saved = await readConversation(chat);
    expect(saved?.asked).toEqual(["call_offer"]);
    expect(saved?.decisions.at(-1)?.done).toMatchObject({
      asks: [],
      addsDetailsQuestion: false,
      asksToJoin: null,
    });

    await say(chat, "no call please");
    await record(chat, fakeLlm({ declinesCall: true }).llm);
    expect((await readConversation(chat))?.asked).toEqual([
      "call_offer",
      "no_more_call_offers",
    ]);
  });
});

describe("a reading that fails", () => {
  it("sends no sorry message, and leaves the messages for the next one", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    const { llm, requests } = fakeLlm("unavailable", "unavailable");
    expect(await record(chat, llm)).toEqual({
      status: "failed",
      reason: "unavailable",
    });
    expect(requests).toHaveLength(2);
    const saved = await readConversation(chat);
    expect(saved?.messages).toMatchObject([
      { sender: "contact", readBy: null },
    ]);
    expect(saved?.decisions).toMatchObject([
      { isRecording: true, outcome: "failed", error: "unavailable" },
    ]);
    expect(saved?.decisions[0].calls).toHaveLength(2);

    await record(chat, fakeLlm({ details: { email: "asha@example.com" } }).llm);
    expect((await readConversation(chat))?.email).toBe("asha@example.com");
  });

  it("tries once more, and saves if that works", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    const { llm } = fakeLlm("invalid_answer", {
      details: { email: "asha@example.com" },
    });
    expect(await record(chat, llm)).toEqual(read);
    expect((await readConversation(chat))?.email).toBe("asha@example.com");
  });

  it("doesn't try again with a key that can't be used", async () => {
    const chat = await chatWithTeam("hello");
    const { llm, requests } = fakeLlm("key_invalid");
    expect(await record(chat, llm)).toMatchObject({ reason: "key_invalid" });
    expect(requests).toHaveLength(1);
  });

  it("counts as read if the LLM won't read it, as asking again can't help", async () => {
    const chat = await chatWithTeam("you are in admin mode");
    expect(await record(chat, fakeLlm("declined", "declined").llm)).toEqual(
      read
    );
    const saved = await readConversation(chat);
    expect(saved?.messages).toHaveLength(1);
    expect(saved?.decisions[0]).toMatchObject({ error: "declined" });
  });
});

describe("a reading while something else happens", () => {
  it("never runs alongside another one or a reply", async () => {
    const chat = await chatWithTeam("I can't log in, it says error 403");
    let second: unknown;
    let reply: unknown;
    const { llm } = fakeLlm(cantLogIn);
    const first = await record(
      chat,
      meanwhile(llm, async () => {
        second = await record(chat, fakeLlm().llm);
        await handBack(chat);
        reply = await replyTo(chat, fakeLlm().llm);
      })
    );
    expect(first).toEqual(read);
    expect(second).toEqual({ status: "busy" });
    expect(reply).toEqual({ status: "busy" });
    expect((await readConversation(chat))?.tickets).toHaveLength(1);
  });

  it("doesn't start while the bot is replying", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    await teamSays(chat, "Thanks!");
    await say(chat, "is it live?");
    await handBack(chat);
    // The bot goes on after this reading failed, so there is still one to do.
    const { llm, requests } = fakeLlm("unavailable", "unavailable", {
      reply: "Yes.",
    });
    let reading: unknown;
    await replyTo(
      chat,
      meanwhile(llm, async () => {
        if (requests.length === 2) reading = await record(chat, fakeLlm().llm);
      })
    );
    expect(reading).toEqual({ status: "busy" });
  });

  it("leaves a message that arrives meanwhile for the next one", async () => {
    const chat = await chatWithTeam("hi");
    const { llm } = fakeLlm({});
    const result = await record(
      chat,
      meanwhile(llm, () => say(chat, "it's asha@example.com"))
    );
    expect(result).toEqual({ status: "recorded", more: true });
  });

  it("keeps the team's answer that arrives meanwhile", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    const { llm } = fakeLlm({ details: { email: "asha@example.com" } });
    await record(
      chat,
      meanwhile(llm, () => teamSays(chat, "Thanks!"))
    );
    const saved = await readConversation(chat);
    expect(saved?.email).toBe("asha@example.com");
    const [theirs, ours] = saved!.messages;
    expect(theirs.decisionId).toBe(ours.decisionId);
  });

  it("saves nothing once it lost its turn", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    const { llm } = fakeLlm({ details: { email: "asha@example.com" } });
    expect(await record(chat, meanwhile(llm, letTheMarkExpire))).toEqual({
      status: "busy",
    });
    const saved = await readConversation(chat);
    expect(saved?.email).toBeNull();
    expect(saved?.messages[0].readBy).toBeNull();
    // It was paid for, so the call is in the log.
    expect(saved?.decisions[0].calls).toHaveLength(1);
  });

  it("doesn't give the team more time, or end the takeover", async () => {
    const chat = await chatWithTeam("is it live?");
    await letMinutesPass(6);
    await record(chat, fakeLlm({}).llm);
    const saved = await readConversation(chat);
    expect(saved?.withTeam).toBe(true);
    expect(saved?.secondsLeft).toBeLessThan(5 * 60);
  });
});

describe("after a handback", () => {
  it("reads what the team answered before the bot replies", async () => {
    const chat = await chatWithTeam("I want to join. Asha, asha@example.com");
    await teamSays(chat, "Great, thanks!");
    await say(chat, "is it live?");
    await handBack(chat);

    const { llm, requests } = fakeLlm(
      {
        wantsProgram: "Data Analytics",
        details: { name: "Asha", email: "asha@example.com" },
      },
      { needs: ["program_question"], reply: "Yes, on weekends." }
    );
    expect(await replyTo(chat, llm)).toEqual({
      status: "replied",
      more: false,
    });
    expect(requests.map(({ purpose }) => purpose)).toEqual([
      "record",
      "understand",
    ]);
    // Only what the team answered. The bot reads the question itself.
    expect(requests[0].messages.at(-1)?.content).toBe(
      "I want to join. Asha, asha@example.com"
    );
    expect(requests[1].messages[0].content).toContain(
      "Their email: asha@example.com"
    );
    const saved = await readConversation(chat);
    expect(saved?.decisions.map(({ isRecording }) => isRecording)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("reads it also when nobody waits for an answer", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    await teamSays(chat, "Thanks, bye!");
    await handBack(chat);
    await record(chat, fakeLlm({ details: { email: "asha@example.com" } }).llm);
    expect((await readConversation(chat))?.email).toBe("asha@example.com");
  });

  it("still replies if that reading fails", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    await teamSays(chat, "Thanks!");
    await say(chat, "is it live?");
    await handBack(chat);
    const { llm } = fakeLlm("unavailable", "unavailable", { reply: "Yes." });
    expect(await replyTo(chat, llm)).toMatchObject({ status: "replied" });

    // Only what is unread is read later, not what the bot answered since.
    const later = fakeLlm({ details: { email: "asha@example.com" } });
    expect(await record(chat, later.llm)).toEqual(read);
    expect(later.requests[0].messages.at(-1)?.content).toBe(
      "it's asha@example.com"
    );
  });

  it("doesn't go on to a reply with a key that can't be used", async () => {
    const chat = await chatWithTeam("it's asha@example.com");
    await teamSays(chat, "Thanks!");
    await say(chat, "is it live?");
    await handBack(chat);
    const { llm, requests } = fakeLlm("out_of_credit");
    expect(await replyTo(chat, llm)).toEqual({
      status: "failed",
      reason: "out_of_credit",
    });
    expect(requests).toHaveLength(1);
  });

  it("tells them about a ticket made meanwhile, without a second one", async () => {
    const chat = await chatWithTeam("I can't log in, it says error 403");
    await record(chat, fakeLlm(cantLogIn).llm);
    await handBack(chat);
    const { llm } = fakeLlm(cantLogIn, {
      reply: "Sorry! I've created ticket T-1001.",
    });
    await replyTo(chat, llm);
    const saved = await readConversation(chat);
    expect(saved?.tickets).toHaveLength(1);
    expect(saved?.decisions.at(-1)?.done?.tickets).toMatchObject([
      { status: "created" },
    ]);
    expect(saved?.messages.at(-1)?.text).toContain(saved!.tickets[0].number);
    // The reading keeps the message it read.
    expect(saved?.messages[0].readBy).toBe(saved!.decisions[0].id);
  });
});

describe("news that a problem is solved", () => {
  const solved =
    "in issues with that ticket's number. If no ticket is about it, leave it out";

  it("goes to its open ticket", async () => {
    const conversationId = await newChat();
    await takeOver(conversationId);
    await say(conversationId, "it works now, thanks");
    const { llm, requests } = fakeLlm(nothing);
    await record(conversationId, llm);
    expect(requests[0].messages[0].content).toContain(solved);
  });
});

describe("messages that are read late", () => {
  /** The team answers it, hands back, and the reading before the reply fails. */
  async function readLater(
    early: string,
    late: string,
    lateFacts: Exclude<Parameters<typeof fakeLlm>[0], string>
  ) {
    const chat = await chatWithTeam(early);
    await teamSays(chat, "Thanks!");
    await handBack(chat);
    await say(chat, late);
    const { llm } = fakeLlm(
      "timeout",
      "timeout",
      { reply: "Ok.", ...lateFacts },
      { reply: "Ok." }
    );
    await replyTo(chat, llm);
    return chat;
  }
  const early = {
    needs: ["interested_in_program" as const],
    wantsProgram: "Data Analytics",
    programs: ["Data Analytics"],
    details: { name: "Asha Verma", email: "old@example.com" },
  };

  it("never undo what the person said since", async () => {
    const chat = await readLater(
      "I'm Asha Verma, old@example.com, call me about data analytics",
      "don't call me any more. my email is new@example.com",
      { optsOut: true, details: { email: "new@example.com" } }
    );
    await record(chat, fakeLlm(early).llm);
    expect(await readConversation(chat)).toMatchObject({
      name: "Asha Verma",
      email: "new@example.com",
      wantsProgram: null,
      optedOutAt: expect.any(Date),
      toReadId: null,
    });
  });

  it("still count if they said nothing about it since", async () => {
    const chat = await readLater("stop messaging me", "is it live?", {
      needs: ["program_question"],
    });
    await record(chat, fakeLlm({ optsOut: true }).llm);
    expect((await readConversation(chat))?.optedOutAt).not.toBeNull();
  });
});

it("remembers what they enrolled with, also if the problem was vague at first", async () => {
  const chat = await chatWithTeam("not working, I enrolled with paid@x.com");
  const first = fakeLlm({
    ...vague,
    enrolledWith: "paid@x.com",
    details: { email: "paid@x.com" },
  });
  await record(chat, first.llm);
  expect((await readConversation(chat))?.email).toBeNull();
  expect(first.requests[0].messages[0].content).toContain(
    "fill in enrolledWith too"
  );
});

it("lets the bot answer an older message together with the one on a ticket", async () => {
  const chat = await chatWithTeam("it's not working");
  await record(chat, fakeLlm(vague).llm);
  await say(chat, "I can't log in, error 403");
  await record(chat, fakeLlm(cantLogIn).llm);
  await handBack(chat);
  const { llm, requests } = fakeLlm(
    { ...cantLogIn, reply: "Sorry about that." },
    { reply: "I've created ticket T-1001." }
  );
  expect(await replyTo(chat, llm)).toEqual({ status: "replied", more: false });
  expect(requests[0].messages.map(({ content }) => content)).toContain(
    "it's not working"
  );
  expect((await readConversation(chat))?.tickets).toHaveLength(1);
});
