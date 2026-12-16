import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  contacts,
  conversations,
  leads,
  messages,
  programs,
} from "@/db/schema";

const HISTORY_LIMIT = 20;

export type Situation = NonNullable<Awaited<ReturnType<typeof loadSituation>>>;

/** Everything one reply may need, or null if the conversation doesn't exist. */
export async function loadSituation(conversationId: number) {
  const db = getDb();
  const inConversation = eq(messages.conversationId, conversationId);
  const [[found], allPrograms, theirLeads, unanswered, answered] =
    await Promise.all([
      db
        .select({
          person: contacts,
          programId: conversations.programId,
          callTime: conversations.callTime,
          asked: conversations.asked,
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
  return {
    conversationId,
    now: new Date(),
    ...found,
    programs: allPrograms,
    leads: theirLeads,
    history: [...answered.reverse(), ...unanswered].slice(-HISTORY_LIMIT),
    unanswered,
  };
}
