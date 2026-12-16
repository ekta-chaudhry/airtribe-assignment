import { asc, desc, eq, inArray } from "drizzle-orm";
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
  return found.map(({ id, ...ticket }) => ({
    number: ticketNumber(id),
    ...ticket,
    messages: words
      .filter(({ ticketId }) => ticketId === id)
      .map(({ id, text }) => ({ id, text })),
  }));
}
