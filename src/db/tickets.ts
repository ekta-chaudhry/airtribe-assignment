import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
} from "drizzle-orm";
import { ticketNumber } from "@/ticket-number";
import { getDb } from ".";
import {
  contacts,
  conversations,
  messages,
  programs,
  ticketMessages,
  tickets,
} from "./schema";

/** The most tickets the list shows. */
export const TICKETS_LIMIT = 100;

/** The latest tickets, newest first, each with the person's own words. */
export async function listTickets() {
  const db = getDb();
  const found = await db
    .select({
      id: tickets.id,
      createdAt: tickets.createdAt,
      category: tickets.category,
      summary: tickets.summary,
      wasEnrolled: tickets.wasEnrolled,
      enrolledWith: tickets.enrolledWith,
      closedAt: tickets.closedAt,
      reopenedAt: tickets.reopenedAt,
      name: contacts.name,
      phone: contacts.phone,
      program: programs.name,
      cohort: contacts.cohort,
      conversationId: tickets.conversationId,
      messageId: tickets.messageId,
    })
    .from(tickets)
    .innerJoin(conversations, eq(conversations.id, tickets.conversationId))
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(programs, eq(programs.id, contacts.enrolledProgramId))
    .orderBy(desc(tickets.id))
    .limit(TICKETS_LIMIT);
  const words = await db
    .select({
      ticketId: ticketMessages.ticketId,
      id: messages.id,
      text: messages.text,
    })
    .from(ticketMessages)
    .innerJoin(messages, eq(messages.id, ticketMessages.messageId))
    .where(
      inArray(
        ticketMessages.ticketId,
        found.map(({ id }) => id)
      )
    )
    .orderBy(asc(messages.position));
  return found.map((ticket) => ({
    number: ticketNumber(ticket.id),
    ...ticket,
    messages: words
      .filter(({ ticketId }) => ticketId === ticket.id)
      .map(({ id, text }) => ({ id, text })),
  }));
}

/** What opening a closed ticket again sets, whoever opens it. */
export const reopening = { closedAt: null, reopenedAt: sql`now()` };

/**
 * Closes a ticket, or opens it again and notes when. A ticket already that way
 * stays as it is. False if there is no such ticket.
 */
export async function setTicketClosed(id: number, closed: boolean) {
  const db = getDb();
  const changed = await db
    .update(tickets)
    .set(closed ? { closedAt: sql`now()` } : reopening)
    .where(
      and(
        eq(tickets.id, id),
        closed ? isNull(tickets.closedAt) : isNotNull(tickets.closedAt)
      )
    )
    .returning({ id: tickets.id });
  if (changed.length > 0) return true;
  const found = await db.query.tickets.findFirst({ where: eq(tickets.id, id) });
  return found !== undefined;
}
