import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { missingDetails } from "@/bot/create-lead";
import { getDb } from ".";
import { contacts, conversations, leads, messages, programs } from "./schema";

/** The most leads the list shows. */
export const LEADS_LIMIT = 100;

/**
 * The program a chat was last about: the one they last mentioned, or else the
 * one they wanted to join.
 */
export const lastProgramId =
  sql<number>`coalesce(${conversations.lastProgramId}, ${conversations.programId})`.mapWith(
    Number
  );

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

/**
 * People who said they want to join a program but haven't given every detail,
 * once per program, from their latest chat about it. Only asking about a
 * program doesn't count: that sets `last_program_id`, never `program_id`.
 * Nobody who asked not to be called is listed.
 */
export async function listUnfinished() {
  return (await findUnfinished()).slice(0, LEADS_LIMIT);
}

/** Everyone unfinished, newest first, before the page limit. */
async function findUnfinished() {
  const db = getDb();
  const hasLead = db
    .select({ id: leads.id })
    .from(leads)
    .where(
      and(
        eq(leads.contactId, conversations.contactId),
        eq(leads.programId, conversations.programId)
      )
    );
  const lastMessage = db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversations.id),
        eq(messages.sender, "contact")
      )
    )
    .orderBy(desc(messages.position))
    .limit(1);
  const found = await db
    .selectDistinctOn([conversations.contactId, conversations.programId], {
      conversationId: conversations.id,
      programId: conversations.programId,
      program: programs.name,
      messageId: sql<string | null>`(${lastMessage})`,
      person: contacts,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .innerJoin(programs, eq(programs.id, conversations.programId))
    .where(
      and(
        isNotNull(conversations.programId),
        sql`not exists (${hasLead})`,
        // Asking not to be called, in any chat, takes them off the list.
        isNull(contacts.optedOutAt)
      )
    )
    .orderBy(
      conversations.contactId,
      conversations.programId,
      desc(conversations.id)
    );
  return found
    .map(({ person, programId, ...chat }) => ({
      ...chat,
      contactId: person.id,
      programId,
      name: person.name,
      phone: person.preferredPhone ?? person.phone,
      missing: missingDetails(person, programId),
    }))
    .filter(({ missing }) => missing.length > 0)
    .sort((a, b) => b.conversationId - a.conversationId);
}

/**
 * Visitors who asked about a program, for the team to nudge, about the one they
 * mentioned last. Unfinished people, learners, the sample person and anyone
 * with a lead for that program are left out.
 */
export async function listAskedAboutProgram() {
  const db = getDb();
  const programId = lastProgramId;
  const lastMessage = db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversations.id),
        eq(messages.sender, "contact")
      )
    )
    .orderBy(desc(messages.position))
    .limit(1);
  const hasLead = db
    .select({ id: leads.id })
    .from(leads)
    .where(
      and(
        eq(leads.contactId, conversations.contactId),
        eq(leads.programId, programId)
      )
    );
  const [latest, unfinished] = await Promise.all([
    db
      .selectDistinctOn([conversations.contactId], {
        contactId: conversations.contactId,
        conversationId: conversations.id,
        programId,
        program: programs.name,
        hasLead: sql<boolean>`exists (${hasLead})`,
        messageId: sql<string | null>`(${lastMessage})`,
        person: contacts,
      })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .innerJoin(programs, eq(programs.id, programId))
      .where(
        and(isNull(contacts.enrolledProgramId), eq(contacts.isSample, false))
      )
      .orderBy(conversations.contactId, desc(conversations.id)),
    // All of them, not only the first page, so nobody shows in both groups.
    findUnfinished(),
  ]);
  const inUnfinished = new Set(unfinished.map(({ contactId }) => contactId));
  return latest
    .filter(
      ({ contactId, hasLead }) => !hasLead && !inUnfinished.has(contactId)
    )
    .map(
      ({
        person,
        contactId,
        conversationId,
        programId,
        program,
        messageId,
      }) => ({
        contactId,
        conversationId,
        programId,
        program,
        messageId,
        name: person.name,
        phone: person.preferredPhone ?? person.phone,
      })
    )
    .sort((a, b) => b.conversationId - a.conversationId)
    .slice(0, LEADS_LIMIT);
}
