import { and, asc, desc, eq, isNull, lte } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db";
import {
  contacts,
  conversations,
  decisions,
  llmCalls,
  messages,
  programs,
} from "@/db/schema";
import type { Llm, LlmFailure } from "@/llm";
import { understand } from "./understand";

const HISTORY_LIMIT = 20;

type NewDecision = typeof decisions.$inferInsert;

export type ReplyResult =
  | { status: "replied" }
  | { status: "nothing_to_answer" }
  | { status: "failed"; reason: LlmFailure };

/** Makes one reply to everything unanswered in a conversation. */
export async function replyTo(
  conversationId: number,
  llm: Llm
): Promise<ReplyResult> {
  const situation = await load(conversationId);
  const lastUnanswered = situation?.unanswered.at(-1);
  if (!situation || !lastUnanswered) return { status: "nothing_to_answer" };

  const result = await understand(llm, situation);

  // No transaction is open during the LLM call. What it led to is saved together.
  return getDb().transaction(async (tx) => {
    const record = async (values: Omit<NewDecision, "conversationId">) => {
      const [decision] = await tx
        .insert(decisions)
        .values({ ...values, conversationId })
        .returning({ id: decisions.id });
      await tx
        .insert(llmCalls)
        .values({ ...result.call, decisionId: decision.id });
      return decision.id;
    };

    if (!result.ok) {
      await record({ outcome: "failed", error: result.reason });
      return { status: "failed", reason: result.reason };
    }

    const { reply, ...understood } = result.value;
    const decisionId = await record({ outcome: "replied", understood });
    await tx.insert(messages).values({
      id: randomUUID(),
      conversationId,
      sender: "bot",
      text: reply,
      decisionId,
    });
    // Messages that arrived during the call stay unanswered.
    await tx
      .update(messages)
      .set({ decisionId })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          isNull(messages.decisionId),
          lte(messages.position, lastUnanswered.position)
        )
      );
    return { status: "replied" };
  });
}

async function load(conversationId: number) {
  const db = getDb();
  const [[person], allPrograms, latest] = await Promise.all([
    db
      .select({
        name: contacts.name,
        enrolledProgram: programs.name,
        cohort: contacts.cohort,
      })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .leftJoin(programs, eq(programs.id, contacts.enrolledProgramId))
      .where(eq(conversations.id, conversationId)),
    db.select().from(programs).orderBy(asc(programs.id)),
    db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.position))
      .limit(HISTORY_LIMIT),
  ]);
  if (!person) return null;

  // A message sent during the last reply was saved before that reply. Moving
  // unanswered messages to the end shows the LLM what it still has to answer.
  const ordered = latest.reverse();
  const unanswered = ordered.filter((message) => !message.decisionId);
  const answered = ordered.filter((message) => message.decisionId);
  return {
    person,
    programs: allPrograms,
    history: [...answered, ...unanswered],
    unanswered,
  };
}
