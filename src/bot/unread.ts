import { and, eq, not, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { conversations, messages } from "@/db/schema";
import { teamHasIt } from "@/db/takeover";

/**
 * Whether reading along has to cover a message: one of the person's that no LLM
 * has read, and that the bot won't read by itself. While the team has the chat
 * that is every unread one. Otherwise it is one the team answered: the bot reads
 * the rest when it replies. For a query on messages and conversations.
 */
export const isToRead = sql<boolean>`(
  ${messages.sender} = 'contact'
  and ${messages.readBy} is null
  and case when ${messages.decisionId} is null then ${teamHasIt} else exists (
    select 1 from ${messages} as answer
    where answer.decision_id = ${messages.decisionId} and answer.sender = 'team'
  ) end
)`;

/** Whether anything is left to read along with. */
export async function hasToRead(conversationId: number) {
  return (await find(conversationId)).length > 0;
}

/** Whether the bot has the chat, but the team answered something in it unread. */
export async function hasToCatchUp(conversationId: number) {
  return (await find(conversationId, not(teamHasIt))).length > 0;
}

const find = (conversationId: number, also?: ReturnType<typeof not>) =>
  getDb()
    .select({ id: messages.id })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(and(eq(messages.conversationId, conversationId), isToRead, also))
    .limit(1);
