import { asc, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { normalizePhone } from "@/phone";
import { getDb } from ".";
import {
  contacts,
  conversations,
  decisions,
  llmCalls,
  messages,
  programs,
} from "./schema";

/** Opens a new conversation, or returns null if the phone number isn't valid. */
export async function startConversation(writtenPhone: string) {
  const phone = normalizePhone(writtenPhone);
  if (!phone) return null;

  return getDb().transaction(async (tx) => {
    // Updating the phone to itself makes Postgres return the existing row too.
    const [contact] = await tx
      .insert(contacts)
      .values({ phone })
      .onConflictDoUpdate({ target: contacts.phone, set: { phone } })
      .returning({ id: contacts.id });
    const [conversation] = await tx
      .insert(conversations)
      .values({ contactId: contact.id })
      .returning({ id: conversations.id });
    return { contactId: contact.id, conversationId: conversation.id };
  });
}

/**
 * Saves a message from the contact. Saving the same id again changes nothing.
 * Returns false if the conversation doesn't exist.
 */
export async function saveMessage(message: {
  id: string;
  conversationId: number;
  text: string;
}) {
  const db = getDb();
  const conversation = await db.query.conversations.findFirst({
    where: eq(conversations.id, message.conversationId),
    columns: { id: true },
  });
  if (!conversation) return false;
  await db
    .insert(messages)
    .values({ ...message, sender: "contact" })
    .onConflictDoNothing();
  return true;
}

/** A conversation with its messages and its decision log, or null. */
export async function readConversation(id: number) {
  const db = getDb();
  const [[conversation], messageRows, decisionRows, callRows] =
    await Promise.all([
      db
        .select({
          id: conversations.id,
          createdAt: conversations.createdAt,
          asked: conversations.asked,
          phone: contacts.phone,
          name: contacts.name,
          email: contacts.email,
          preferredPhone: contacts.preferredPhone,
          yearsOfExperience: contacts.yearsOfExperience,
          currentRole: contacts.currentRole,
          enrolledProgram: programs.name,
          cohort: contacts.cohort,
          optedOutAt: contacts.optedOutAt,
        })
        .from(conversations)
        .innerJoin(contacts, eq(contacts.id, conversations.contactId))
        .leftJoin(programs, eq(programs.id, contacts.enrolledProgramId))
        .where(eq(conversations.id, id)),
      db
        .select()
        .from(messages)
        .where(eq(messages.conversationId, id))
        .orderBy(asc(messages.position)),
      db
        .select()
        .from(decisions)
        .where(eq(decisions.conversationId, id))
        .orderBy(asc(decisions.id)),
      db
        .select(getTableColumns(llmCalls))
        .from(llmCalls)
        .innerJoin(decisions, eq(decisions.id, llmCalls.decisionId))
        .where(eq(decisions.conversationId, id))
        .orderBy(asc(llmCalls.id)),
    ]);
  if (!conversation) return null;
  return {
    ...conversation,
    messages: messageRows,
    decisions: decisionRows.map((decision) => ({
      ...decision,
      calls: callRows.filter((call) => call.decisionId === decision.id),
    })),
  };
}

/** The most conversations the list shows. Older ones still open by their link. */
export const LIST_LIMIT = 100;

/** The latest conversations, newest first. */
export async function listConversations() {
  const lastMessage = getDb()
    .select({ text: messages.text })
    .from(messages)
    .where(eq(messages.conversationId, conversations.id))
    .orderBy(desc(messages.position))
    .limit(1);
  return getDb()
    .select({
      id: conversations.id,
      createdAt: conversations.createdAt,
      phone: contacts.phone,
      name: contacts.name,
      lastMessage: sql<string | null>`(${lastMessage})`,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .orderBy(desc(conversations.id))
    .limit(LIST_LIMIT);
}
