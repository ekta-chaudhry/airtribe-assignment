import { beforeEach, describe, expect, it } from "vitest";
import { replyTo } from "@/bot";
import { getDb } from "@/db";
import { readConversation, saveMessage } from "@/db/conversations";
import { contacts } from "@/db/schema";
import { fakeLlm, newChat, say, seedProgram } from "./helpers";

const greeting = {
  needs: ["greeting" as const],
  programs: [],
  missingFact: null,
  reply: "Hi! What would you like to know?",
};

describe("replying", () => {
  beforeEach(async () => {
    await seedProgram();
  });

  it("saves the reply, what was understood and what it cost", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    const { llm } = fakeLlm(greeting);

    expect(await replyTo(chat, llm)).toEqual({ status: "replied" });

    const saved = await readConversation(chat);
    expect(saved?.messages.map(({ sender, text }) => [sender, text])).toEqual([
      ["contact", "hello"],
      ["bot", "Hi! What would you like to know?"],
    ]);
    expect(saved?.decisions).toHaveLength(1);
    const [decision] = saved!.decisions;
    expect(decision).toMatchObject({
      outcome: "replied",
      error: null,
      understood: { needs: ["greeting"], programs: [], missingFact: null },
    });
    expect(decision.calls).toHaveLength(1);
    expect(decision.calls[0]).toMatchObject({
      purpose: "understand",
      model: "fake-model",
      inputTokens: 900,
      outputTokens: 60,
      costUsd: 0.00012,
      durationMs: 5,
      outcome: "ok",
    });
    expect(decision.calls[0].prompt).toBeTruthy();
    expect(decision.calls[0].answer).toContain("What would you like to know?");
    expect(saved?.messages.map((message) => message.decisionId)).toEqual([
      decision.id,
      decision.id,
    ]);
  });

  it.each([
    "key_invalid",
    "out_of_credit",
    "timeout",
    "unavailable",
    "invalid_answer",
  ] as const)(
    "logs a failed call (%s) and makes up no reply",
    async (reason) => {
      const chat = await newChat();
      await say(chat, "hello");

      expect(await replyTo(chat, fakeLlm(reason).llm)).toEqual({
        status: "failed",
        reason,
      });

      const saved = await readConversation(chat);
      expect(saved?.messages).toMatchObject([
        { sender: "contact", text: "hello", decisionId: null },
      ]);
      expect(saved?.decisions).toMatchObject([
        {
          outcome: "failed",
          error: reason,
          understood: null,
          calls: [{ outcome: reason, costUsd: 0.00012 }],
        },
      ]);
    }
  );

  it("answers a message after an earlier try failed", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    await replyTo(chat, fakeLlm("timeout").llm);

    expect(await replyTo(chat, fakeLlm(greeting).llm)).toEqual({
      status: "replied",
    });
    const saved = await readConversation(chat);
    expect(saved?.messages).toHaveLength(2);
    expect(saved?.decisions).toHaveLength(2);
  });

  it("makes no call when nothing is unanswered", async () => {
    const chat = await newChat();
    const nothing = { status: "nothing_to_answer" };
    expect(await replyTo(chat, fakeLlm().llm)).toEqual(nothing);

    await say(chat, "hello");
    await replyTo(chat, fakeLlm(greeting).llm);
    expect(await replyTo(chat, fakeLlm().llm)).toEqual(nothing);
    expect(await replyTo(999, fakeLlm().llm)).toEqual(nothing);
  });

  it("sends the LLM only the last 20 messages, oldest first", async () => {
    const chat = await newChat();
    for (let n = 1; n <= 25; n++) await say(chat, `message ${n}`);
    const { llm, requests } = fakeLlm(greeting);
    await replyTo(chat, llm);

    const [system, ...history] = requests[0].messages;
    expect(system.role).toBe("system");
    expect(history).toHaveLength(20);
    expect(history[0].content).toBe("message 6");
    expect(history[19].content).toBe("message 25");
  });

  it("gives the LLM the program summaries and the person's enrolment", async () => {
    const program = await seedProgram("Product Management", "Has 14 modules.");
    const chat = await newChat();
    await getDb()
      .update(contacts)
      .set({ name: "Asha", enrolledProgramId: program.id, cohort: 12 });
    await say(chat, "hello");
    const { llm, requests } = fakeLlm(greeting);
    await replyTo(chat, llm);

    const { content } = requests[0].messages[0];
    expect(content).toContain("Runs for 12 weeks.");
    expect(content).toContain("Has 14 modules.");
    expect(content).toContain("Asha");
    expect(content).toContain("Product Management, Cohort 12");
  });

  it("leaves a message sent during a reply unanswered", async () => {
    const chat = await newChat();
    await say(chat, "hello");
    const { llm } = fakeLlm(greeting);
    await replyTo(chat, {
      async fillIn(request) {
        await say(chat, "one more thing");
        return llm.fillIn(request);
      },
    });

    const saved = await readConversation(chat);
    const answered = saved?.messages
      .filter((message) => message.sender === "contact")
      .map((message) => [message.text, message.decisionId !== null]);
    expect(answered).toEqual([
      ["hello", true],
      ["one more thing", false],
    ]);
    const next = fakeLlm(greeting);
    expect(await replyTo(chat, next.llm)).toEqual({ status: "replied" });
    // It was saved before the bot's reply, but it's what the bot must answer.
    expect(next.requests[0].messages.at(-1)).toEqual({
      role: "user",
      content: "one more thing",
    });
  });

  it("saves a message once, even if it is sent twice", async () => {
    const chat = await newChat();
    const id = await say(chat, "hello");
    await saveMessage({ id, conversationId: chat, text: "hello" });
    expect((await readConversation(chat))?.messages).toHaveLength(1);
  });
});
