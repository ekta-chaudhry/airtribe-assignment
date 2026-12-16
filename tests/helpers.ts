import { randomUUID } from "node:crypto";
import * as bot from "@/bot";
import { getDb } from "@/db";
import { saveMessage, startConversation } from "@/db/conversations";
import { programs } from "@/db/schema";
import type { Llm, LlmFailure, LlmRequest } from "@/llm";
import type { Understanding } from "@/bot/understand";

/** An LLM that gives the chosen answers in order and remembers what it was asked. */
export function fakeLlm(
  ...answers: ((Understanding & { reply: string }) | LlmFailure)[]
) {
  const requests: LlmRequest<unknown>[] = [];
  const llm: Llm = {
    async fillIn<T>(request: LlmRequest<T>) {
      requests.push(request);
      const answer = answers.shift();
      if (!answer) throw new Error("The bot made more LLM calls than expected");
      const call = {
        purpose: request.purpose,
        attempt: 1,
        model: "fake-model",
        inputTokens: 900,
        outputTokens: 60,
        costUsd: 0.00012,
        durationMs: 5,
        prompt: request.messages,
      };
      if (typeof answer === "string") {
        return {
          ok: false as const,
          reason: answer,
          call: { ...call, outcome: answer, error: "details", answer: null },
        };
      }
      return {
        ok: true as const,
        value: request.form.parse(answer),
        call: {
          ...call,
          outcome: "ok" as const,
          error: null,
          answer: JSON.stringify(answer),
        },
      };
    },
  };
  return { llm, requests };
}

/** The bot's entry function, without the wait for more messages. */
export const replyTo: typeof bot.replyTo = (id, llm, options) =>
  bot.replyTo(id, llm, { waitMs: 0, ...options });

export async function seedProgram(
  name = "Data Analytics",
  summary = "Runs for 12 weeks."
) {
  const [program] = await getDb()
    .insert(programs)
    .values({
      name,
      summary,
      source: "https://example.com",
      checkedOn: "2026-12-16",
    })
    .returning();
  return program;
}

export async function newChat(phone = "98765 43210") {
  const chat = await startConversation(phone);
  if (!chat) throw new Error("Invalid phone number in a test");
  return chat.conversationId;
}

export async function say(conversationId: number, text: string) {
  const id = randomUUID();
  await saveMessage({ id, conversationId, text });
  return id;
}
