import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { conversations } from "@/db/schema";
import { hasToRead } from "@/db/unread";
import type { Llm, LlmFailure } from "@/llm";
import { decide } from "./decide";
import { startDecision } from "./decision-log";
import { readAlong } from "./read-along";
import { ASKS_NOTHING, lastProgramAfter, markRead, save } from "./save";
import { loadSituation } from "./situation";
import { endTurn, holdTurn, takeTurnToRead } from "./turn";

export type RecordResult =
  /** `more` means there is more to read, so ask again. */
  | { status: "recorded"; more: boolean }
  | { status: "nothing_to_read" }
  /** A reply or another reading has the chat, or this one lost its turn. */
  | { status: "busy" }
  /** Nothing was saved, and the messages stay unread. */
  | { status: "failed"; reason: Exclude<LlmFailure, "declined"> };

/**
 * Reads what the person told the team, and saves their details, leads, tickets
 * and wishes by the same rules as a reply (ADR 0008). It sends nothing. It takes
 * one LLM call and at most one retry, and never runs alongside a reply.
 */
export async function record(
  conversationId: number,
  llm: Llm
): Promise<RecordResult> {
  const startedAt = performance.now();
  const db = getDb();
  if (!(await hasToRead(conversationId))) return { status: "nothing_to_read" };
  const turn = await takeTurnToRead(conversationId);
  if (turn === "busy") return { status: "busy" };

  const situation = await loadSituation(conversationId, "read_along");
  if (!situation || situation.newMessages.length === 0) {
    await endTurn(db, turn);
    return { status: "nothing_to_read" };
  }
  const { newMessages } = situation;
  const decisionLog = await startDecision(turn, llm, {
    startedAt,
    isRecording: true,
  });
  if (!decisionLog) return { status: "busy" };
  const { id: decisionId, log } = decisionLog;

  // No transaction is open during the call, and it saves only if it is still
  // this reading's turn.
  const result = await readAlong(decisionLog.llm, situation);
  if (!result.ok && result.reason !== "declined") {
    const { reason } = result;
    return db.transaction(async (tx) => {
      if (!(await endTurn(tx, turn))) return { status: "busy" };
      await log(tx, { outcome: "failed", error: reason });
      return { status: "failed", reason };
    });
  }

  const done = await db.transaction(async (tx) => {
    if (!(await holdTurn(tx, turn))) return false;
    if (!result.ok) {
      // Reading it again wouldn't help, so this counts as read.
      await markRead(tx, newMessages, decisionId);
      await log(tx, { outcome: "replied", error: result.reason });
    } else {
      const understood = {
        ...result.value,
        missingFact: null,
        asksWhichProgram: false,
        detailsQuestion: "",
      };
      const decision = decide(understood, situation);
      const saved = await save(tx, situation, decision, decisionId);
      const { asked } = situation;
      await tx
        .update(conversations)
        .set({
          lastProgramId: lastProgramAfter(situation, decision),
          // They told the team no, so the bot doesn't offer a call again.
          ...(decision.endsCallOffers &&
            !asked.includes("no_more_call_offers") && {
              asked: [...asked, "no_more_call_offers" as const],
            }),
        })
        .where(eq(conversations.id, conversationId));
      await log(tx, {
        outcome: "replied",
        understood,
        done: { ...saved, ...ASKS_NOTHING },
      });
    }
    return endTurn(tx, turn);
  });
  if (!done) return { status: "busy" };
  return { status: "recorded", more: await hasToRead(conversationId) };
}
