import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "@/db";
import { conversations, messages } from "@/db/schema";
import { lockChat } from "@/db/takeover";

/** Must be longer than the 25 seconds a reply may take, so only a crashed one runs out. */
const BUSY_SECONDS = 40;

export type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];
type Db = ReturnType<typeof getDb> | Transaction;

/** The turn of one reply, or of reading along, in a conversation (ADR 0004). */
export type Turn = { conversationId: number; owner: string };

/** Takes the turn for a reply, unless the team has the chat. */
export const takeTurn = (conversationId: number) =>
  take(conversationId, { toReply: true });

/** Takes the turn to read along, whoever has the chat. */
export async function takeTurnToRead(conversationId: number) {
  const turn = await take(conversationId, { toReply: false });
  return turn === "with_team" ? "busy" : turn;
}

/**
 * Sets the busy mark, unless someone else's turn has it. The chat is locked
 * meanwhile, so two requests at once can't both succeed.
 */
async function take(
  conversationId: number,
  { toReply }: { toReply: boolean }
): Promise<Turn | "busy" | "with_team"> {
  const owner = randomUUID();
  return getDb().transaction(async (tx) => {
    const chat = await lockChat(tx, conversationId);
    if (toReply && chat?.withTeam) return "with_team";
    const taken = await tx
      .update(conversations)
      .set({
        busyUntil: sql`now() + make_interval(secs => ${BUSY_SECONDS})`,
        busyOwner: owner,
        // The team's time to answer ran out, if it ever had the chat.
        ...(toReply && { takenOverAt: null }),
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
    return taken.length > 0 ? { conversationId, owner } : "busy";
  });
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

/** Whether it is still this reply's turn, without keeping it so. */
export async function hasTurn(turn: Turn) {
  const found = await getDb()
    .select({ id: conversations.id })
    .from(conversations)
    .where(stillMine(turn));
  return found.length > 0;
}

/**
 * Removes the busy mark. Returns false if it ran out, or another reply or
 * the team took over: then the caller may not save anything.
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
