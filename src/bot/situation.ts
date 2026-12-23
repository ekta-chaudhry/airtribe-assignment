import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import { getDb } from "@/db";
import {
  contacts,
  conversations,
  decisions,
  leads,
  messages,
  programs,
  ticketMessages,
  tickets,
} from "@/db/schema";
import { isToRead } from "@/db/unread";
import type { Facts } from "./facts";
import { DECLINED, OLD_SORRY, SORRY } from "./fixed-replies";

export { DECLINED, SORRY } from "./fixed-replies";

const HISTORY_LIMIT = 20;
/** How many messages before the new ones reading along gets to see. */
const EARLIER_LIMIT = 10;

export type Situation = NonNullable<Awaited<ReturnType<typeof loadSituation>>>;

/**
 * Everything one reply may need, or reading along with the team. Null if the
 * conversation doesn't exist.
 */
export async function loadSituation(
  conversationId: number,
  mode: "reply" | "read_along" = "reply"
) {
  const db = getDb();
  // The team can answer a message before any LLM has read it.
  const dealtWith = mode === "reply" ? sql`decision_id` : sql`read_by`;
  const [[found], allPrograms, theirLeads, theirTickets, read] =
    await Promise.all([
      db
        .select({
          person: contacts,
          programId: conversations.programId,
          callTime: conversations.callTime,
          lastProgramId: conversations.lastProgramId,
          asked: conversations.asked,
          vagueIssue: conversations.vagueIssue,
          nudgedAt: conversations.nudgedAt,
          /** They wrote nothing after the team's latest nudge that was dealt with. */
          answeringNudge: sql<boolean>`exists (
          select 1 from ${messages} as nudge
          join ${decisions} on ${decisions.id} = nudge.decision_id
          where nudge.conversation_id = ${conversations.id}
          and ${decisions.isNudge}
          and not exists (
            select 1 from ${messages} as answer
            where answer.conversation_id = nudge.conversation_id
            and answer.sender = 'contact'
            and answer.${dealtWith} is not null
            and answer.position > nudge.position
          )
        )`,
          /** Where the team's first and latest nudge are in the chat. */
          firstNudge: nudgePosition(sql`min`),
          latestNudge: nudgePosition(sql`max`),
          /** In the whole chat: the team may have written a lot since. */
          hasReplied: sql<boolean>`exists (
          select 1 from ${messages} as reply
          where reply.conversation_id = ${conversations.id}
          and reply.sender = 'bot'
          and reply.text not in (${SORRY}, ${OLD_SORRY}, ${DECLINED})
        )`,
        })
        .from(conversations)
        .innerJoin(contacts, eq(contacts.id, conversations.contactId))
        .where(eq(conversations.id, conversationId)),
      db.select().from(programs).orderBy(asc(programs.id)),
      db
        .select({
          id: leads.id,
          programId: leads.programId,
          callTime: leads.callTime,
          messageId: leads.messageId,
        })
        .from(leads)
        .innerJoin(conversations, eq(conversations.contactId, leads.contactId))
        .where(eq(conversations.id, conversationId))
        .orderBy(asc(leads.id)),
      // Every ticket of theirs: they are all in this chat.
      db
        .select({
          id: tickets.id,
          messageId: tickets.messageId,
          category: tickets.category,
          summary: tickets.summary,
          enrolledWith: tickets.enrolledWith,
          /** When the team closed it. Empty while it is open. */
          closedAt: tickets.closedAt,
          /** Every message on it. */
          messageIds: sql<string[]>`json_agg(${ticketMessages.messageId})`,
        })
        .from(tickets)
        .innerJoin(ticketMessages, eq(ticketMessages.ticketId, tickets.id))
        .where(eq(tickets.conversationId, conversationId))
        .groupBy(tickets.id)
        .orderBy(asc(tickets.id)),
      mode === "reply"
        ? readForReply(conversationId)
        : readAlong(conversationId),
    ]);
  if (!found) return null;
  const { hasReplied, firstNudge, latestNudge, ...chat } = found;
  let { newMessages, history } = read;
  if (mode === "reply") {
    // After a lost reply, or after the team had the chat, some messages are on
    // a ticket but still unanswered. They get their reply first, with any before
    // them, and what came later gets the next one.
    const lastOnTicket = newMessages.findLastIndex(({ id }) =>
      theirTickets.some(({ messageIds }) => messageIds.includes(id))
    );
    if (lastOnTicket >= 0) {
      const later = newMessages.slice(lastOnTicket + 1);
      history = history.filter((it) => !later.includes(it));
      newMessages = newMessages.slice(0, lastOnTicket + 1);
    }
    history = history.slice(-HISTORY_LIMIT);
  }
  const last = newMessages.at(-1);
  // A nudge they hadn't seen yet can't be what they answer.
  const isAfter = (nudge: number | null) =>
    last !== undefined && nudge !== null && nudge < last.position;
  return {
    mode,
    conversationId,
    now: new Date(),
    ...chat,
    nudgedAt: isAfter(firstNudge) ? chat.nudgedAt : null,
    answeringNudge: chat.answeringNudge && isAfter(latestNudge),
    /** What an LLM already understood from messages after the new ones. */
    saidSince: last ? await factsAfter(conversationId, last.position) : [],
    programs: allPrograms,
    leads: theirLeads,
    tickets: theirTickets,
    history,
    /** What the LLM has to deal with now: the messages this decision is about. */
    newMessages,
    isFirstReply: !hasReplied,
  };
}

const isNudge = sql<boolean>`exists (
  select 1 from ${decisions} as nudge
  where nudge.id = "messages"."decision_id" and nudge.is_nudge
)`;

const nudgePosition = (which: ReturnType<typeof sql>) =>
  sql<number | null>`(
    select ${which}("messages"."position") from ${messages}
    where "messages"."conversation_id" = "conversations"."id"
    and "messages"."sender" <> 'contact' and ${isNudge}
  )`.mapWith(Number);

/** Messages can be read late, after newer ones, when an earlier reading failed. */
async function factsAfter(
  conversationId: number,
  position: number
): Promise<Facts[]> {
  const rows = await getDb()
    .selectDistinctOn([decisions.id], { understood: decisions.understood })
    .from(messages)
    .innerJoin(decisions, eq(decisions.id, messages.readBy))
    .where(
      and(
        eq(messages.conversationId, conversationId),
        gt(messages.position, position)
      )
    );
  return rows.flatMap(({ understood }) => understood ?? []);
}

/** What is unanswered, and the chat before it. */
async function readForReply(conversationId: number) {
  const inConversation = eq(messages.conversationId, conversationId);
  const [newMessages, answered] = await Promise.all([
    // The oldest first. What doesn't fit goes into the next reply.
    getDb()
      .select()
      .from(messages)
      .where(and(inConversation, isNull(messages.decisionId)))
      .orderBy(asc(messages.position))
      .limit(HISTORY_LIMIT),
    // A message sent during a reply was saved before that reply, but answered
    // by the next one. Ordering by decision puts it with its own answer.
    getDb()
      .select()
      .from(messages)
      .where(and(inConversation, isNotNull(messages.decisionId)))
      .orderBy(desc(messages.decisionId), desc(messages.position))
      .limit(HISTORY_LIMIT),
  ]);
  return { newMessages, history: [...answered.reverse(), ...newMessages] };
}

/**
 * What no LLM has read yet, in the order it was written and with our own
 * messages in between, and a few messages before it. It ends with their last
 * unread message, or before one of theirs that isn't to be read now, or before a
 * nudge, whose answer is read by itself.
 */
async function readAlong(conversationId: number) {
  const db = getDb();
  const inConversation = eq(messages.conversationId, conversationId);
  const [first] = await db
    .select({ position: messages.position })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(and(inConversation, isToRead))
    .orderBy(asc(messages.position))
    .limit(1);
  if (!first) return { newMessages: [], history: [] };
  const [earlier, rows] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(and(inConversation, lt(messages.position, first.position)))
      .orderBy(desc(messages.position))
      .limit(EARLIER_LIMIT),
    db
      .select({ message: getTableColumns(messages), isToRead, isNudge })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(and(inConversation, gte(messages.position, first.position)))
      .orderBy(asc(messages.position))
      .limit(HISTORY_LIMIT),
  ]);
  const end = rows.findIndex(
    (row) => row.isNudge || (row.message.sender === "contact" && !row.isToRead)
  );
  const part = end < 0 ? rows : rows.slice(0, end);
  const last = part.findLastIndex((row) => row.isToRead);
  return {
    newMessages: part.filter((row) => row.isToRead).map((row) => row.message),
    history: [
      ...earlier.reverse(),
      ...part.slice(0, last + 1).map((row) => row.message),
    ],
  };
}

/** The programs a call can be about: not their own, and without a lead yet. */
export const programsForACall = ({ person, programs, leads }: Situation) =>
  programs.filter(
    ({ id }) =>
      id !== person.enrolledProgramId &&
      !leads.some((lead) => lead.programId === id)
  );
