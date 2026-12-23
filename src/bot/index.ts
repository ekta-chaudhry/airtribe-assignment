import { desc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db";
import { conversations, decisions, llmCalls, messages } from "@/db/schema";
import {
  isAboutTheKey,
  withinReplyLimits,
  type Llm,
  type LlmCall,
  type LlmFailure,
} from "@/llm";
import { decide } from "./decide";
import { choicesFor } from "./choices";
import { changesTheReply, save, type Done } from "./save";
import { DECLINED, loadSituation, SORRY } from "./situation";
import {
  endTurn,
  hasTurn,
  hasUnanswered,
  holdTurn,
  takeTurn,
  type Transaction,
} from "./turn";
import { joined, understand } from "./understand";
import { writeReply } from "./write-reply";

/** How long people get to send their next quick message. */
const WAIT_MS = 1_500;

export type ReplyResult =
  /** `more` means messages are still unanswered, so ask again. */
  | { status: "replied"; more: boolean }
  | { status: "nothing_to_answer" }
  /** Another reply is being made, or this one lost its turn. */
  | { status: "busy" }
  /** Someone on the team took the chat over, so the bot stays quiet. */
  | { status: "with_team" }
  | { status: "failed"; reason: Exclude<LlmFailure, "declined"> };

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
  if (turn === "busy" || turn === "with_team") return { status: turn };

  await new Promise((done) => setTimeout(done, waitMs));
  const situation = await loadSituation(conversationId);
  if (!situation || situation.unanswered.length === 0) {
    await endTurn(db, turn);
    return { status: "nothing_to_answer" };
  }

  // The team may have taken the chat over during the wait.
  const decisionId = await db.transaction(async (tx) => {
    if (!(await holdTurn(tx, turn))) return null;
    const [decision] = await tx
      .insert(decisions)
      .values({ conversationId, outcome: "working" })
      .returning({ id: decisions.id });
    return decision.id;
  });
  if (decisionId === null) return { status: "busy" };
  const limitedLlm = withinReplyLimits(llm, {
    startedAt,
    mayGoOn: () => hasTurn(turn),
    log: (call) => logCall(decisionId, call),
  });
  const log = (
    tx: Transaction,
    values: Partial<typeof decisions.$inferInsert>
  ) => tx.update(decisions).set(values).where(eq(decisions.id, decisionId));
  const say = (
    tx: Transaction,
    text: string,
    choices: string[] | null = null
  ) =>
    tx.insert(messages).values({
      id: randomUUID(),
      conversationId,
      sender: "bot",
      text,
      choices,
      decisionId,
    });

  // Only what the LLM has read. Anything that arrived later stays unanswered.
  const markAnswered = (tx: Transaction) =>
    tx
      .update(messages)
      .set({ decisionId })
      .where(
        inArray(
          messages.id,
          situation.unanswered.map((message) => message.id)
        )
      );

  /** Nothing to send: the messages stay unanswered, unless asking again can't help. */
  const fail = (reason: LlmFailure) =>
    db.transaction(async (tx): Promise<ReplyResult> => {
      if (!(await endTurn(tx, turn))) return { status: "busy" };
      if (reason === "declined") {
        // Sending it again wouldn't help, so this counts as an answer.
        await log(tx, { outcome: "replied", error: reason });
        await say(tx, DECLINED);
        await markAnswered(tx);
        const more = await hasUnanswered(tx, conversationId);
        return { status: "replied", more };
      }
      await log(tx, { outcome: "failed", error: reason });
      if (
        !isAboutTheKey(reason) &&
        !(await justSaidSorry(tx, conversationId))
      ) {
        await say(tx, SORRY);
      }
      return { status: "failed", reason };
    });

  // No transaction is open during an LLM call, and each one saves only if it
  // is still this reply's turn.
  const result = await understand(limitedLlm, situation);
  if (!result.ok) return fail(result.reason);

  const { introduction, answers, next, language, ...understood } = result.value;
  const decision = decide(understood, situation);

  /** Our code adds these two, so what it saves as asked is in the reply. */
  const withOurParts = (done: Done, body: string | null) =>
    joined(
      situation.isFirstReply ? introduction : null,
      body,
      done.addsDetailsQuestion ? decision.detailsQuestion : null
    );

  const finish = async (
    tx: Transaction,
    done: Done,
    reply: string
  ): Promise<ReplyResult> => {
    if (!(await endTurn(tx, turn))) return { status: "busy" };
    await log(tx, { outcome: "replied" });
    // Saved with the reply that asks, so a question nobody saw isn't counted.
    await tx
      .update(conversations)
      .set({
        asked: [
          ...new Set([
            ...situation.asked,
            ...done.asks,
            ...(decision.endsCallOffers
              ? (["no_more_call_offers"] as const)
              : []),
          ]),
        ],
        lastProgramId: decision.lastProgramId,
        vagueIssue: decision.vagueIssue,
      })
      .where(eq(conversations.id, conversationId));
    await say(tx, reply, choicesFor(done, understood, situation));
    await markAnswered(tx);
    return { status: "replied", more: await hasUnanswered(tx, conversationId) };
  };

  const saved = await db.transaction(async (tx) => {
    if (!(await holdTurn(tx, turn)))
      return { result: { status: "busy" } as const };
    const done = await save(tx, situation, decision);
    await log(tx, { understood, done });
    // The draft was written before our code acted, so it can't state a result.
    // Only its answers still hold. A blank draft is written by the second call.
    // Our question for details is the one thing the reply asks, so it takes
    // the place of what the draft says next.
    const body = joined(answers, done.addsDetailsQuestion ? null : next);
    const isBlank = body === "" && !done.addsDetailsQuestion;
    if (changesTheReply(done) || isBlank) return { done };
    return { result: await finish(tx, done, withOurParts(done, body)) };
  });
  if (saved.result) return saved.result;

  // If this server stops here, the messages are still unanswered. The next
  // reply covers them, and knows what is already saved.
  // Asking to be written to instead of called reads like a question, but only
  // our code knows the answer: the second call states it. So the draft's
  // answers go on only if they also asked about a program or a problem.
  const keepsDraftAnswers =
    saved.done.optedOut !== "now" ||
    understood.needs.some(
      (need) => need === "program_question" || need === "problem"
    );
  const written = await writeReply(limitedLlm, situation, saved.done, {
    answers: keepsDraftAnswers ? answers : null,
    language,
  });
  if (!written.ok) return fail(written.reason);
  const { done } = saved;
  return db.transaction((tx) =>
    finish(tx, done, withOurParts(done, written.reply))
  );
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
