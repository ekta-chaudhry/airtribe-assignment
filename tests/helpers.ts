import { randomUUID } from "node:crypto";
import { sql, type AnyColumn } from "drizzle-orm";
import * as bot from "@/bot";
import { getDb } from "@/db";
import { saveMessage, startConversation } from "@/db/conversations";
import { conversations, messages, programs } from "@/db/schema";
import { postTeamMessage } from "@/db/takeover";
import type { Llm, LlmFailure, LlmRequest } from "@/llm";
import type { Understanding } from "@/bot/understand";

/** What the LLM fills in when a message holds nothing for our code to act on. */
export const nothing = {
  needs: [],
  programs: [],
  missingFact: null,
  wantsProgram: null,
  details: {
    name: null,
    email: null,
    phone: null,
    yearsOfExperience: null,
    currentRole: null,
  },
  noLongerInterested: false,
  optsOut: false,
  callTime: null,
  asksWhichProgram: false,
  declinesCall: false,
  wrongDetail: null,
  detailsQuestion: "",
  issues: [],
  enrolledWith: null,
} satisfies Understanding;

type Understood = Partial<Omit<Understanding, "details">> & {
  details?: Partial<Understanding["details"]>;
  language?: string;
  introduction?: string;
  /** The part of the draft that answers their questions. */
  answers?: string | null;
  /** Only if it isn't the same as the reply. */
  next?: string | null;
  /** The rest of the draft in the first call, the whole reply in the second. */
  reply?: string;
};

/** A filled-in form: only what matters to the test, and the draft reply. */
export function form({ details, ...understood }: Understood) {
  return {
    ...nothing,
    language: "English",
    introduction: null,
    answers: null,
    next: understood.reply ?? null,
    ...understood,
    details: { ...nothing.details, ...details },
  };
}

/** An LLM that gives the chosen answers in order and remembers what it was asked. */
export function fakeLlm(...answers: (Understood | LlmFailure)[]) {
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
      // The second call's form only has a reply, so the rest is left out there.
      const value = request.form.safeParse(form(answer));
      if (!value.success) {
        return {
          ok: false as const,
          reason: "invalid_answer" as const,
          call: {
            ...call,
            outcome: "invalid_answer" as const,
            error: "details",
            answer: JSON.stringify(answer),
          },
        };
      }
      return {
        ok: true as const,
        value: value.data,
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
  if (!chat || chat === "sample") throw new Error("Not a phone for a test");
  return chat.conversationId;
}

export async function say(conversationId: number, text: string) {
  const id = randomUUID();
  await saveMessage({ id, conversationId, text });
  return id;
}

/** Sends a message as the team. Returns what came of it. */
export const teamSays = (conversationId: number, text: string) =>
  postTeamMessage({ id: randomUUID(), conversationId, text });

/** Moves everything in the chats back in time, as if these minutes had passed. */
export async function letMinutesPass(minutes: number) {
  const earlier = (column: AnyColumn) =>
    sql`${column} - make_interval(secs => ${minutes * 60})`;
  await getDb()
    .update(messages)
    .set({ createdAt: earlier(messages.createdAt) });
  await getDb()
    .update(conversations)
    .set({ takenOverAt: earlier(conversations.takenOverAt) });
}

/** An LLM during whose call something else happens. */
export function meanwhile(llm: Llm, happens: () => Promise<unknown>): Llm {
  return {
    async fillIn(request) {
      await happens();
      return llm.fillIn(request);
    },
  };
}

/** Makes the busy mark run out, as if 40 seconds had passed. */
export const letTheMarkExpire = () =>
  getDb()
    .update(conversations)
    .set({ busyUntil: new Date(Date.now() - 1_000) });
