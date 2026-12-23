import { and, eq, isNotNull, isNull, lt, not, sql } from "drizzle-orm";
import { getDb } from ".";
import { contacts, conversations, decisions, messages } from "./schema";

/**
 * Who has a chat: the bot, or the team after someone took it over (ADR 0007).
 * Every change of that locks the chat first. All of them are here, except that a
 * reply taking its turn also ends a takeover whose time ran out (turn.ts).
 */

type Db = ReturnType<typeof getDb>;
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** How long the person waits for the team before the bot takes the chat back. */
const MINUTES_TO_ANSWER = 10;

/**
 * When the bot takes the chat back: 10 minutes after the person's latest
 * unanswered message, or after the takeover if that came later. Empty while
 * nobody is waiting. For a query on conversations, whose columns are written
 * out because Drizzle can leave the table's name out inside a subquery.
 */
const botTakesOverAt = sql`(
  select greatest(max(waiting.created_at), "conversations"."taken_over_at")
    + make_interval(mins => ${sql.raw(String(MINUTES_TO_ANSWER))})
  from ${messages} as waiting
  where waiting.conversation_id = "conversations"."id"
  and waiting.sender = 'contact'
  and waiting.decision_id is null
  and "conversations"."taken_over_at" is not null
  having count(*) > 0
)`;

/** Whether the team has the chat now. For any query on conversations. */
export const teamHasIt = sql<boolean>`(
  "conversations"."taken_over_at" is not null
  and coalesce(${botTakesOverAt} > now(), true)
)`;

/**
 * Locks a chat and tells who has it, or null if there is no such chat. The lock
 * comes in a statement of its own: the next one then sees what another request
 * saved while this one waited.
 */
export async function lockChat(tx: Transaction, conversationId: number) {
  const isIt = eq(conversations.id, conversationId);
  await tx
    .select({ id: conversations.id })
    .from(conversations)
    .where(isIt)
    .for("no key update");
  const [chat] = await tx
    .select({ isSample: contacts.isSample, withTeam: teamHasIt })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(isIt);
  return chat ?? null;
}

/** What a page shows about who has the chat. For a query on conversations. */
export const controlColumns = {
  withTeam: teamHasIt,
  /** Until the bot takes the chat back. Empty while nobody is waiting. */
  secondsLeft: sql<
    number | null
  >`case when ${teamHasIt} then ceil(extract(epoch from ${botTakesOverAt} - now())) end`.mapWith(
    Number
  ),
  /** The same moment for everyone who asks, so a page can tell if it moved. */
  botTakesOverAt: sql<
    string | null
  >`case when ${teamHasIt} then ${botTakesOverAt}::text end`,
};

type Refusal = "not_found" | "sample";

/**
 * Gives the chat to the team, so the bot stays quiet. A reply it is still
 * writing is dropped, but what that reply already saved stays.
 */
export async function takeOver(
  conversationId: number
): Promise<"ok" | Refusal> {
  return getDb().transaction(async (tx) => {
    const chat = await lockChat(tx, conversationId);
    if (!chat) return "not_found";
    if (chat.isSample) return "sample";
    // A second click may not give the team more time.
    if (chat.withTeam) return "ok";
    await giveToTeam(tx, conversationId);
    return "ok";
  });
}

/** Gives a chat to the team that the bot has. Lock it first. */
export async function giveToTeam(tx: Transaction, conversationId: number) {
  await tx
    .update(conversations)
    .set({
      takenOverAt: sql`now()`,
      // The reply being written loses its turn, so it can't save any more.
      busyUntil: null,
      busyOwner: null,
      // The question about it is the team's to settle now, not a ticket.
      vagueIssue: null,
    })
    .where(eq(conversations.id, conversationId));
  // That reply can't close its own log any more. It may not be the latest
  // decision: a nudge has one too.
  await tx
    .update(decisions)
    .set({ outcome: "failed", error: "taken_over" })
    .where(
      and(
        eq(
          decisions.id,
          sql`(select max(id) from decisions where conversation_id = ${conversationId} and outcome = 'working')`
        )
      )
    );
}

/** Gives the chat back to the bot, which answers what is still unanswered. */
export async function handBack(
  conversationId: number
): Promise<"ok" | Refusal> {
  return getDb().transaction(async (tx) => {
    const chat = await lockChat(tx, conversationId);
    if (!chat) return "not_found";
    if (chat.isSample) return "sample";
    await tx
      .update(conversations)
      .set({ takenOverAt: null })
      .where(eq(conversations.id, conversationId));
    return "ok";
  });
}

/**
 * Ends a takeover whose time to answer ran out. Called before the person's next
 * message is saved, because that message would give the team another 10 minutes.
 */
export async function endLateTakeover(conversationId: number) {
  const isIt = eq(conversations.id, conversationId);
  const [late] = await getDb()
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(isIt, isNotNull(conversations.takenOverAt), not(teamHasIt)));
  if (!late) return;
  await getDb().transaction(async (tx) => {
    // An answer sent in time may still have been on its way.
    const chat = await lockChat(tx, conversationId);
    if (chat?.withTeam) return;
    await tx.update(conversations).set({ takenOverAt: null }).where(isIt);
  });
}

/**
 * Sends a message from the team, as written. It answers everything the person
 * wrote before it. Refused while the bot has the chat. Sending the same id
 * again changes nothing.
 */
export async function postTeamMessage({
  id,
  conversationId,
  text,
}: {
  id: string;
  conversationId: number;
  text: string;
}): Promise<"ok" | "with_bot" | Refusal> {
  return getDb().transaction(async (tx) => {
    const chat = await lockChat(tx, conversationId);
    if (!chat) return "not_found";
    if (chat.isSample) return "sample";
    // Saved before, and only the answer to the page got lost.
    const inChat = eq(messages.conversationId, conversationId);
    const [sent] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(and(inChat, eq(messages.id, id), eq(messages.sender, "team")));
    if (sent) return "ok";
    if (!chat.withTeam) return "with_bot";

    await writeAsTeam(tx, { id, conversationId, text });
    return "ok";
  });
}

/**
 * Saves a message from the team, or a nudge. While the team has the chat, it
 * answers everything the person wrote before it. Lock the chat first.
 */
export async function writeAsTeam(
  tx: Transaction,
  {
    id,
    conversationId,
    text,
    nudge,
  }: {
    id: string;
    conversationId: number;
    text: string;
    nudge?: {
      choices: string[];
      /** Whether the team has the chat. If not, the bot answers what waits. */
      withTeam: boolean;
    };
  }
) {
  // Like every message but the person's, it has a decision that wrote it.
  const [decision] = await tx
    .insert(decisions)
    .values({ conversationId, outcome: "replied", isNudge: Boolean(nudge) })
    .returning({ id: decisions.id });
  const [{ position }] = await tx
    .insert(messages)
    .values({
      id,
      conversationId,
      sender: "team",
      text,
      choices: nudge?.choices,
      decisionId: decision.id,
    })
    .returning({ position: messages.position });
  if (nudge && !nudge.withTeam) return;
  await tx
    .update(messages)
    .set({ decisionId: decision.id })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        isNull(messages.decisionId),
        // One that arrived in between is still unanswered.
        lt(messages.position, position)
      )
    );
}
