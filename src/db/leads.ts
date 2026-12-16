import { desc, eq, sql } from "drizzle-orm";
import { getDb } from ".";
import { contacts, leads, messages, programs } from "./schema";

/** The most leads the list shows. */
export const LEADS_LIMIT = 100;

/** The latest leads, newest first, each with the message that completed it. */
export async function listLeads() {
  return getDb()
    .select({
      id: leads.id,
      createdAt: leads.createdAt,
      name: contacts.name,
      email: contacts.email,
      phone: sql<string>`coalesce(${contacts.preferredPhone}, ${contacts.phone})`,
      yearsOfExperience: contacts.yearsOfExperience,
      currentRole: contacts.currentRole,
      program: programs.name,
      callTime: leads.callTime,
      optedOutAt: contacts.optedOutAt,
      conversationId: messages.conversationId,
      messageId: leads.messageId,
      message: messages.text,
    })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .innerJoin(programs, eq(programs.id, leads.programId))
    .innerJoin(messages, eq(messages.id, leads.messageId))
    .orderBy(desc(leads.id))
    .limit(LEADS_LIMIT);
}
