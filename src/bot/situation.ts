import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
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
import { DECLINED, OLD_SORRY, SORRY } from "./fixed-replies";

export { DECLINED, SORRY } from "./fixed-replies";

const HISTORY_LIMIT = 20;
const EARLIER_TICKETS_LIMIT = 10;

export type Situation = NonNullable<Awaited<ReturnType<typeof loadSituation>>>;

/** Everything one reply may need, or null if the conversation doesn't exist. */
export async function loadSituation(conversationId: number) {
  const db = getDb();
  const inConversation = eq(messages.conversationId, conversationId);
  const [
    [found],
    allPrograms,
    theirLeads,
    theirTickets,
    earlierTickets,
    unanswered,
    answered,
  ] = await Promise.all([
    db
      .select({
        person: contacts,
        programId: conversations.programId,
        callTime: conversations.callTime,
        lastProgramId: conversations.lastProgramId,
        asked: conversations.asked,
        vagueIssue: conversations.vagueIssue,
        nudgedAt: conversations.nudgedAt,
        /** The team's latest nudge has no answered message from them after it. */
        answeringNudge: sql<boolean>`exists (
          select 1 from ${messages} as nudge
          join ${decisions} on ${decisions.id} = nudge.decision_id
          where nudge.conversation_id = ${conversations.id}
          and ${decisions.isNudge}
          and not exists (
            select 1 from ${messages} as answer
            where answer.conversation_id = nudge.conversation_id
            and answer.sender = 'contact'
            and answer.decision_id is not null
            and answer.position > nudge.position
          )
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
    // Only this chat's. Tickets from earlier chats can't be changed.
    db
      .select({
        id: tickets.id,
        messageId: tickets.messageId,
        category: tickets.category,
        summary: tickets.summary,
        enrolledWith: tickets.enrolledWith,
        /** Every message on it. */
        messageIds: sql<string[]>`json_agg(${ticketMessages.messageId})`,
      })
      .from(tickets)
      .innerJoin(ticketMessages, eq(ticketMessages.ticketId, tickets.id))
      .where(eq(tickets.conversationId, conversationId))
      .groupBy(tickets.id)
      .orderBy(asc(tickets.id)),
    // The same person's latest, to answer a question about them.
    db
      .select({
        id: tickets.id,
        category: tickets.category,
        summary: tickets.summary,
      })
      .from(tickets)
      .innerJoin(conversations, eq(conversations.id, tickets.conversationId))
      .where(
        and(
          ne(conversations.id, conversationId),
          eq(
            conversations.contactId,
            db
              .select({ contactId: conversations.contactId })
              .from(conversations)
              .where(eq(conversations.id, conversationId))
          )
        )
      )
      .orderBy(desc(tickets.id))
      .limit(EARLIER_TICKETS_LIMIT),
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
  if (!found) return null;
  // After a lost reply, some messages are on a ticket but still unanswered.
  // They get their reply first, and what came later gets the next one.
  const onTicket = unanswered.filter(({ id }) =>
    theirTickets.some(({ messageIds }) => messageIds.includes(id))
  );
  const toAnswer = onTicket.length > 0 ? onTicket : unanswered;
  return {
    conversationId,
    now: new Date(),
    ...found,
    programs: allPrograms,
    leads: theirLeads,
    tickets: theirTickets,
    /** From other chats, newest first. They can't be changed here. */
    earlierTickets,
    history: [...answered.reverse(), ...toAnswer].slice(-HISTORY_LIMIT),
    unanswered: toAnswer,
    isFirstReply: !answered.some(
      ({ sender, text }) =>
        sender === "bot" && ![SORRY, OLD_SORRY, DECLINED].includes(text)
    ),
  };
}

/** The programs a call can be about: not their own, and without a lead yet. */
export const programsForACall = ({ person, programs, leads }: Situation) =>
  programs.filter(
    ({ id }) =>
      id !== person.enrolledProgramId &&
      !leads.some((lead) => lead.programId === id)
  );
