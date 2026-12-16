import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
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
import {
  isAboutTheKey,
  withinReplyLimits,
  type Llm,
  type LlmCall,
  type LlmFailure,
} from "@/llm";
import { endTurn, hasUnanswered, takeTurn, type Transaction } from "./turn";
import { understand } from "./understand";

const HISTORY_LIMIT = 20;

/** How long people get to send their next quick message. */
const WAIT_MS = 1_500;

/** The bot says this when the LLM can't help. What it couldn't answer stays unanswered. */
const SORRY = "Sorry, I couldn't reply just now. Please send that again.";

export type ReplyResult =
  /** `more` means messages are still unanswered, so ask again. */
  | { status: "replied"; more: boolean }
  | { status: "nothing_to_answer" }
  /** Another reply is being made, or took over from this one. */
  | { status: "busy" }
  | { status: "failed"; reason: LlmFailure };

/** Makes one reply to what is unanswered in a conversation. */
export async function replyTo(
  conversationId: number,
  llm: Llm,
  { waitMs = WAIT_MS } = {}
): Promise<ReplyResult> {
  const startedAt = performance.now();
  const db = getDb();
  if (!(await hasUnanswered(db, conversationId))) {
    return { status: "nothing_to_answer" };
  }
  const turn = await takeTurn(conversationId);
  if (!turn) return { status: "busy" };

  await new Promise((done) => setTimeout(done, waitMs));
  const situation = await load(conversationId);
  if (!situation || situation.unanswered.length === 0) {
    await endTurn(db, turn);
    return { status: "nothing_to_answer" };
  }

  const [{ decisionId }] = await db
    .insert(decisions)
    .values({ conversationId, outcome: "working" })
    .returning({ decisionId: decisions.id });
  const limitedLlm = withinReplyLimits(llm, {
    startedAt,
    log: (call) => logCall(decisionId, call),
  });
  const result = await understand(limitedLlm, situation);

  // No transaction is open during the LLM calls. What they led to is saved
  // together, and only if it is still this reply's turn.
  return db.transaction(async (tx): Promise<ReplyResult> => {
    if (!(await endTurn(tx, turn))) return { status: "busy" };
    const decide = (values: Partial<typeof decisions.$inferInsert>) =>
      tx.update(decisions).set(values).where(eq(decisions.id, decisionId));

    const say = (text: string) =>
      tx.insert(messages).values({
        id: randomUUID(),
        conversationId,
        sender: "bot",
        text,
        decisionId,
      });

    if (!result.ok) {
      await decide({ outcome: "failed", error: result.reason });
      if (
        !isAboutTheKey(result.reason) &&
        !(await justSaidSorry(tx, conversationId))
      ) {
        await say(SORRY);
      }
      return { status: "failed", reason: result.reason };
    }

    const { reply, ...understood } = result.value;
    await decide({ outcome: "replied", understood });
    await say(reply);
    // Only what the LLM has read. Anything that arrived later stays unanswered.
    await tx
      .update(messages)
      .set({ decisionId })
      .where(
        inArray(
          messages.id,
          situation.unanswered.map((message) => message.id)
        )
      );
    return {
      status: "replied",
      more: await hasUnanswered(tx, conversationId),
    };
  });
}

/** The only message a failed decision writes is the sorry one. */
async function justSaidSorry(tx: Transaction, conversationId: number) {
  const [last] = await tx
    .select({ outcome: decisions.outcome })
    .from(messages)
    .leftJoin(decisions, eq(decisions.id, messages.decisionId))
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.position))
    .limit(1);
  return last?.outcome === "failed";
}

/** Saves a call on its own, so its cost is kept even if the reply isn't. */
async function logCall(decisionId: number, call: LlmCall) {
  try {
    await getDb()
      .insert(llmCalls)
      .values({ ...call, decisionId });
  } catch {
    // The database's error repeats the prompt, which holds personal details.
    const { purpose, attempt, model, outcome } = call;
    const { inputTokens, outputTokens, costUsd } = call;
    console.error("An LLM call couldn't be saved", {
      decisionId,
      purpose,
      attempt,
      model,
      inputTokens,
      outputTokens,
      costUsd,
      outcome,
    });
  }
}

async function load(conversationId: number) {
  const db = getDb();
  const inConversation = eq(messages.conversationId, conversationId);
  const [[person], allPrograms, unanswered, answered] = await Promise.all([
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
    // The oldest first. What doesn't fit goes into the next reply.
    db
      .select()
      .from(messages)
      .where(and(inConversation, isNull(messages.decisionId)))
      .orderBy(asc(messages.position))
      .limit(HISTORY_LIMIT),
    // A message sent during a reply was saved before that reply, but answered
    // by the next one. Ordering by decision puts it with its own answer.
    db
      .select()
      .from(messages)
      .where(and(inConversation, isNotNull(messages.decisionId)))
      .orderBy(desc(messages.decisionId), desc(messages.position))
      .limit(HISTORY_LIMIT),
  ]);
  if (!person) return null;
  return {
    person,
    programs: allPrograms,
    history: [...answered.reverse(), ...unanswered].slice(-HISTORY_LIMIT),
    unanswered,
  };
}
