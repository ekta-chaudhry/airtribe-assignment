import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db";
import { conversations, messages } from "@/db/schema";

/** Must be longer than the 25 seconds a reply may take, so only a crashed one runs out. */
const BUSY_SECONDS = 40;

export type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];
type Db = ReturnType<typeof getDb> | Transaction;

/** One reply's turn in a conversation (ADR 0004). */
export type Turn = { conversationId: number; owner: string };

/**
 * Sets the busy mark, or returns null if another reply has it. One statement
 * checks and sets it, so two requests at once can't both succeed.
 */
export async function takeTurn(conversationId: number): Promise<Turn | null> {
  const owner = randomUUID();
  const taken = await getDb()
    .update(conversations)
    .set({
      busyUntil: sql`now() + make_interval(secs => ${BUSY_SECONDS})`,
      busyOwner: owner,
    })
    .where(
      and(
        eq(conversations.id, conversationId),
        or(
          isNull(conversations.busyUntil),
          lt(conversations.busyUntil, sql`now()`)
        )
      )
    )
    .returning({ id: conversations.id });
  return taken.length > 0 ? { conversationId, owner } : null;
}

const stillMine = (turn: Turn) =>
  and(
    eq(conversations.id, turn.conversationId),
    eq(conversations.busyOwner, turn.owner),
    gt(conversations.busyUntil, sql`now()`)
  );

/**
 * Keeps the busy mark, and stops another reply from taking it until this
 * transaction ends. Returns false if it is already lost.
 */
export async function holdTurn(tx: Transaction, turn: Turn) {
  const held = await tx
    .select({ id: conversations.id })
    .from(conversations)
    .where(stillMine(turn))
    .for("no key update");
  return held.length > 0;
}

/**
 * Removes the busy mark. Returns false if it ran out or another reply took
 * over: then the caller may not save anything.
 */
export async function endTurn(db: Db, turn: Turn) {
  const ended = await db
    .update(conversations)
    .set({ busyUntil: null, busyOwner: null })
    .where(stillMine(turn))
    .returning({ id: conversations.id });
  return ended.length > 0;
}

export async function hasUnanswered(db: Db, conversationId: number) {
  const found = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        isNull(messages.decisionId)
      )
    )
    .limit(1);
  return found.length > 0;
}
