import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { record } from "@/bot/record";
import { getDb } from "@/db";
import { readConversation } from "@/db/conversations";
import { contacts, decisions, messages } from "@/db/schema";
import { handBack, lockChat, postTeamMessage, takeOver } from "@/db/takeover";
import {
  fakeLlm,
  letMinutesPass,
  meanwhile,
  newChat,
  replyTo,
  say,
  seedProgram,
  teamSays,
} from "./helpers";

const greeting = {
  needs: ["greeting" as const],
  reply: "Hi! What would you like to know?",
};
const replied = { status: "replied", more: false };

beforeEach(async () => {
  await seedProgram();
});

describe("taking over a chat", () => {
  it("stops the bot from replying, without an LLM call", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    expect(await takeOver(chat)).toBe("ok");

    // Any LLM call would throw, because the fake has no answers.
    expect(await replyTo(chat, fakeLlm().llm)).toEqual({ status: "with_team" });
    const saved = await readConversation(chat);
    expect(saved?.messages).toHaveLength(1);
    expect(saved?.decisions).toHaveLength(0);
  });

  it("only stops the bot in that chat", async () => {
    await takeOver(await newChat());
    const other = await newChat("98765 43211");
    await say(other, "hello");
    expect(await replyTo(other, fakeLlm(greeting).llm)).toEqual(replied);
  });

  it("isn't possible in the sample chat, or in one that doesn't exist", async () => {
    const chat = await newChat();
    await getDb().update(contacts).set({ isSample: true });
    expect(await takeOver(chat)).toBe("sample");
    expect(await takeOver(999)).toBe("not_found");
  });
});

describe("taking over while the bot is writing", () => {
  const joins = {
    needs: ["interested_in_program" as const],
    wantsProgram: "Data Analytics",
    details: {
      name: "Asha Verma",
      email: "asha@example.com",
      yearsOfExperience: 3,
      currentRole: "Accountant",
    },
    reply: "Thanks!",
  };

  it("makes no LLM call if the bot was still waiting for more messages", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    const reply = replyTo(chat, fakeLlm().llm, { waitMs: 300 });
    await new Promise((done) => setTimeout(done, 100));
    await takeOver(chat);

    expect(await reply).toEqual({ status: "busy" });
    const saved = await readConversation(chat);
    expect(saved?.messages).toHaveLength(1);
    expect(saved?.decisions).toHaveLength(0);
  });

  it("drops the reply, and the log says why and what it cost", async () => {
    const chat = await newChat();
    await say(chat, "I want to join. Asha Verma, asha@example.com...");
    const { llm } = fakeLlm(joins);
    const result = await replyTo(
      chat,
      meanwhile(llm, () => takeOver(chat))
    );

    expect(result).toEqual({ status: "busy" });
    const saved = await readConversation(chat);
    expect(saved?.messages).toMatchObject([{ decisionId: null }]);
    expect(saved).toMatchObject({ name: null, leads: [] });
    expect(saved?.decisions).toMatchObject([
      { outcome: "failed", error: "taken_over", done: null },
    ]);
    expect(saved?.decisions[0].calls).toHaveLength(1);
  });

  it("says so in the log of that reply, also if a nudge was sent meanwhile", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    const llm = meanwhile(fakeLlm(greeting).llm, async () => {
      // A nudge has a decision of its own, newer than the reply's.
      await getDb()
        .insert(decisions)
        .values({ conversationId: chat, outcome: "replied", isNudge: true });
      await takeOver(chat);
    });
    await replyTo(chat, llm);
    const saved = await readConversation(chat);
    expect(saved?.decisions).toMatchObject([
      { outcome: "failed", error: "taken_over" },
      { outcome: "replied", error: null },
    ]);
  });

  it("starts no second try", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    const { llm, requests } = fakeLlm("unavailable", greeting);
    await replyTo(
      chat,
      meanwhile(llm, () => takeOver(chat))
    );
    expect(requests).toHaveLength(1);
  });

  it("keeps a lead that was already saved, but sends no reply", async () => {
    const chat = await newChat();
    await say(chat, "I want to join. Asha Verma, asha@example.com...");
    const { llm, requests } = fakeLlm(joins, { reply: "You're in!" });
    await replyTo(
      chat,
      meanwhile(llm, async () => {
        if (requests.length === 1) await takeOver(chat);
      })
    );

    const saved = await readConversation(chat);
    expect(saved?.messages).toHaveLength(1);
    expect(saved?.leads).toMatchObject([{ program: "Data Analytics" }]);
    expect(saved?.decisions).toMatchObject([
      {
        outcome: "failed",
        error: "taken_over",
        done: { lead: { status: "created" } },
      },
    ]);
  });
});

/** The LLM reads what the person told the team, and finds nothing to save. */
const readAlong = (chat: number) => record(chat, fakeLlm({}).llm);

/** A chat the team has, where the person wrote "hello" first. */
async function takenOverChat() {
  const chat = await newChat();
  await say(chat, "hello");
  await takeOver(chat);
  return chat;
}

describe("a message from the team", () => {
  it("is saved as written and answers everything the person wrote before it", async () => {
    const chat = await takenOverChat();
    await say(chat, "anyone there?");
    expect(await teamSays(chat, "Yes, I'm here. I'm Nisha.")).toBe("ok");

    const saved = await readConversation(chat);
    const [decision] = saved!.decisions;
    expect(decision).toMatchObject({ outcome: "replied", calls: [] });
    expect(saved?.messages).toMatchObject([
      { sender: "contact", text: "hello", decisionId: decision.id },
      { sender: "contact", text: "anyone there?", decisionId: decision.id },
      {
        sender: "team",
        text: "Yes, I'm here. I'm Nisha.",
        decisionId: decision.id,
      },
    ]);
  });

  it("leaves what they write after it unanswered", async () => {
    const chat = await takenOverChat();
    await teamSays(chat, "Hi, I'm Nisha.");
    await say(chat, "is it live?");
    const saved = await readConversation(chat);
    expect(saved?.messages.at(-1)).toMatchObject({ decisionId: null });
  });

  it("is saved once, even if it is sent twice", async () => {
    const chat = await takenOverChat();
    const message = { id: randomUUID(), conversationId: chat, text: "Hi!" };
    await postTeamMessage(message);
    await handBack(chat);
    // The first answer got lost, so the page sends it again.
    expect(await postTeamMessage(message)).toBe("ok");
    const saved = await readConversation(chat);
    expect(saved?.messages).toHaveLength(2);
    expect(saved?.decisions).toHaveLength(1);
  });

  it("is refused while the bot has the chat", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    expect(await teamSays(chat, "Hi!")).toBe("with_bot");
    await takeOver(chat);
    await handBack(chat);
    expect(await teamSays(chat, "Hi!")).toBe("with_bot");
    expect((await readConversation(chat))?.messages).toHaveLength(1);
    expect(await teamSays(999, "Hi!")).toBe("not_found");
  });
});

describe("handing back", () => {
  it("lets the bot answer only what the team left unanswered", async () => {
    const chat = await takenOverChat();
    await teamSays(chat, "Hi, I'm Nisha.");
    await say(chat, "is it live?");
    expect(await handBack(chat)).toBe("ok");
    await readAlong(chat);

    const { llm, requests } = fakeLlm({ reply: "Yes, on weekends." });
    expect(await replyTo(chat, llm)).toEqual(replied);
    expect(requests[0].messages.at(-1)).toEqual({
      role: "user",
      content: "is it live?",
    });
    expect(requests[0].messages.at(-2)?.content).toContain(
      "Their new messages start here"
    );
  });

  it("makes no reply if nothing is waiting", async () => {
    const chat = await takenOverChat();
    await teamSays(chat, "Hi, I'm Nisha.");
    await handBack(chat);
    expect(await replyTo(chat, fakeLlm().llm)).toEqual({
      status: "nothing_to_answer",
    });
  });
});

describe("what the bot knows after a handback", () => {
  it("is which messages a person on the team wrote", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    await replyTo(chat, fakeLlm(greeting).llm);
    await takeOver(chat);
    await say(chat, "do you give refunds?");
    await teamSays(chat, "Yes, within 7 days.");
    await say(chat, "great, and is it live?");
    await handBack(chat);
    await readAlong(chat);

    const { llm, requests } = fakeLlm({ reply: "Yes, on weekends." });
    await replyTo(chat, llm);
    expect(requests[0].messages.slice(1)).toEqual([
      { role: "user", content: "hello" },
      { role: "assistant", content: greeting.reply },
      { role: "user", content: "do you give refunds?" },
      { role: "system", content: expect.stringMatching(/person on our team/) },
      { role: "assistant", content: "Yes, within 7 days." },
      { role: "system", content: expect.stringMatching(/new messages start/) },
      { role: "user", content: "great, and is it live?" },
    ]);
    expect(requests[0].messages[0].content).toMatch(
      /What that person said is true/
    );
  });

  it("says nothing about the team in a chat without them", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    const { llm, requests } = fakeLlm(greeting);
    await replyTo(chat, llm);
    expect(requests[0].messages[0].content).not.toMatch(/on our team wrote/);
  });

  it("isn't that it introduced itself, if only the team has written", async () => {
    const chat = await takenOverChat();
    await teamSays(chat, "Hi, I'm Nisha.");
    await say(chat, "is it live?");
    await handBack(chat);
    await readAlong(chat);
    const { llm } = fakeLlm({
      introduction: "Hi, I'm the program assistant.",
      reply: "It is live.",
    });
    await replyTo(chat, llm);
    expect((await readConversation(chat))?.messages.at(-1)?.text).toBe(
      "Hi, I'm the program assistant. It is live."
    );
  });

  it("is that it introduced itself, however long the team talked since", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    await replyTo(chat, fakeLlm(greeting).llm);
    await takeOver(chat);
    for (let i = 0; i < 20; i++) await teamSays(chat, `Line ${i}`);
    await say(chat, "is it live?");
    await handBack(chat);
    const { llm } = fakeLlm({
      introduction: "Hi, I'm the program assistant.",
      reply: "It is live.",
    });
    await replyTo(chat, llm);
    expect((await readConversation(chat))?.messages.at(-1)?.text).toBe(
      "It is live."
    );
  });

  it("no longer turns the next message into a ticket for an old vague problem", async () => {
    const chat = await newChat();
    await say(chat, "it's not working");
    const vague = {
      ticket: "new",
      category: "Other" as const,
      summary: "Something isn't working.",
      saysWhatIsBroken: false,
    };
    await replyTo(
      chat,
      fakeLlm({ needs: ["problem"], issues: [vague], reply: "What exactly?" })
        .llm
    );
    await takeOver(chat);
    await say(chat, "the login");
    await teamSays(chat, "Fixed it for you.");
    await handBack(chat);
    await readAlong(chat);
    await say(chat, "thanks! how long is data analytics?");
    await replyTo(
      chat,
      fakeLlm({ needs: ["program_question"], reply: "12 weeks." }).llm
    );
    expect((await readConversation(chat))?.tickets).toEqual([]);
  });
});

describe("the 10 minutes the team has to answer", () => {
  const botAnswers = async (chat: number) =>
    (await replyTo(chat, fakeLlm(greeting).llm)).status === "replied";

  it("end with the bot taking the chat back and answering", async () => {
    const chat = await takenOverChat();
    await teamSays(chat, "Hi!");
    await readAlong(chat);
    await say(chat, "is it live?");
    await letMinutesPass(9.9);
    expect(await botAnswers(chat)).toBe(false);
    await letMinutesPass(0.2);
    expect(await botAnswers(chat)).toBe(true);
    // It keeps the chat, also for what they write next.
    await say(chat, "thanks");
    expect(await botAnswers(chat)).toBe(true);
    expect(await teamSays(chat, "Sorry, I was away.")).toBe("with_bot");
  });

  it("start again with each message from the person", async () => {
    const chat = await takenOverChat();
    await letMinutesPass(8);
    await say(chat, "hello?");
    await letMinutesPass(8);
    expect(await botAnswers(chat)).toBe(false);
    await letMinutesPass(3);
    expect(await botAnswers(chat)).toBe(true);
  });

  it("stop once the team answers", async () => {
    const chat = await takenOverChat();
    await teamSays(chat, "Hi!");
    await letMinutesPass(60);
    expect(await teamSays(chat, "Still here if you need me.")).toBe("ok");
    await say(chat, "great");
    expect(await botAnswers(chat)).toBe(false);
  });

  it("are given in full when the message was waiting for longer already", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    await letMinutesPass(120);
    await takeOver(chat);
    await letMinutesPass(9);
    expect(await botAnswers(chat)).toBe(false);
    await letMinutesPass(2);
    expect(await botAnswers(chat)).toBe(true);
  });

  it("are stopped by an answer sent just as they end", async () => {
    const chat = await takenOverChat();
    await letMinutesPass(11);
    // The answer was in time, but is still being saved when the bot asks.
    let asked: ReturnType<typeof replyTo> | undefined;
    await getDb().transaction(async (tx) => {
      await lockChat(tx, chat);
      asked = replyTo(chat, fakeLlm().llm);
      await new Promise((done) => setTimeout(done, 200));
      const [{ id }] = await tx
        .insert(decisions)
        .values({ conversationId: chat, outcome: "replied" })
        .returning();
      await tx.update(messages).set({ decisionId: id });
    });
    expect(await asked).toEqual({ status: "with_team" });
  });

  it("are stopped by such an answer also when the person writes meanwhile", async () => {
    const chat = await takenOverChat();
    await letMinutesPass(11);
    let written: Promise<unknown> | undefined;
    await getDb().transaction(async (tx) => {
      await lockChat(tx, chat);
      written = say(chat, "are you there?");
      await new Promise((done) => setTimeout(done, 200));
      const [{ id }] = await tx
        .insert(decisions)
        .values({ conversationId: chat, outcome: "replied" })
        .returning();
      await tx.update(messages).set({ decisionId: id });
    });
    await written;
    expect((await readConversation(chat))?.withTeam).toBe(true);
  });

  it("don't start again by taking over a chat the team already has", async () => {
    const chat = await takenOverChat();
    await letMinutesPass(6);
    expect(await takeOver(chat)).toBe("ok");
    await letMinutesPass(6);
    expect(await botAnswers(chat)).toBe(true);
  });

  it("once over, stay over when the person writes again", async () => {
    const chat = await takenOverChat();
    await letMinutesPass(11);
    // No page was open to ask the bot, so nobody has answered yet.
    await say(chat, "hello?");
    expect(await teamSays(chat, "Hi!")).toBe("with_bot");
    expect(await botAnswers(chat)).toBe(true);
  });

  it("can be had again by taking over once more", async () => {
    const chat = await takenOverChat();
    await letMinutesPass(11);
    await takeOver(chat);
    expect(await botAnswers(chat)).toBe(false);
    expect(await teamSays(chat, "Sorry about the wait!")).toBe("ok");
  });
});
