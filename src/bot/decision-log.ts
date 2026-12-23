import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { decisions, llmCalls } from "@/db/schema";
import { withinReplyLimits, type Llm, type LlmCall } from "@/llm";
import { hasTurn, holdTurn, type Transaction, type Turn } from "./turn";

/**
 * Starts the log of one decision, and gives the LLM to use for it: every call
 * stays within the limits and is logged. Null if the turn is lost already.
 */
export async function startDecision(
  turn: Turn,
  llm: Llm,
  { startedAt, isRecording }: { startedAt: number; isRecording: boolean }
) {
  const { conversationId } = turn;
  // The team may have taken the chat over during the wait.
  const id = await getDb().transaction(async (tx) => {
    if (!(await holdTurn(tx, turn))) return null;
    const [decision] = await tx
      .insert(decisions)
      .values({ conversationId, outcome: "working", isRecording })
      .returning({ id: decisions.id });
    return decision.id;
  });
  if (id === null) return null;
  return {
    id,
    llm: withinReplyLimits(llm, {
      startedAt,
      mayGoOn: () => hasTurn(turn),
      log: (call) => logCall(id, call),
    }),
    log: (tx: Transaction, values: Partial<typeof decisions.$inferInsert>) =>
      tx.update(decisions).set(values).where(eq(decisions.id, id)),
  };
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
