import { randomInt } from "node:crypto";
import { asc, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { normalizePhone } from "@/phone";
import { ticketNumber } from "@/ticket-number";
import { getDb } from ".";
import { readyMadePeople } from "./seed-data";
import {
  contacts,
  conversations,
  decisions,
  leads,
  llmCalls,
  messages,
  programs,
  ticketMessages,
  tickets,
} from "./schema";
import { controlColumns, endLateTakeover, teamHasIt } from "./takeover";
import { latestToRead } from "./unread";

type Db = ReturnType<typeof getDb>;
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Opens the person's one chat, starting it the first time. Returns null if the
 * phone number isn't valid, and "sample" for the person in the sample chat, who
 * stays the same for everyone.
 */
export async function startConversation(writtenPhone: string) {
  const phone = normalizePhone(writtenPhone);
  if (!phone) return null;

  return getDb().transaction(async (tx) => {
    // Updating the phone to itself makes Postgres return the existing row too.
    const [contact] = await tx
      .insert(contacts)
      .values({ phone })
      .onConflictDoUpdate({ target: contacts.phone, set: { phone } })
      .returning({ id: contacts.id, isSample: contacts.isSample });
    if (contact.isSample) return "sample" as const;
    return {
      contactId: contact.id,
      conversationId: await chatOf(tx, contact.id),
    };
  });
}

/** The id of the contact's one chat, made the first time it's needed. */
export async function chatOf(tx: Db | Transaction, contactId: number) {
  // Updating contact_id to itself makes Postgres return the existing row too.
  const [conversation] = await tx
    .insert(conversations)
    .values({ contactId })
    .onConflictDoUpdate({ target: conversations.contactId, set: { contactId } })
    .returning({ id: conversations.id });
  return conversation.id;
}

/** Numbers can run out, so trying for a free one stops after this many. */
const NEW_VISITOR_ATTEMPTS = 20;

/**
 * Opens a chat as someone new, under a made-up number nobody has used yet, so
 * the bot knows nothing about them. Given a profile, they start with it.
 */
export async function startAsNewVisitor(profile: NewProfile = {}) {
  return getDb().transaction(async (tx) => {
    for (let attempt = 0; attempt < NEW_VISITOR_ATTEMPTS; attempt++) {
      // 98000 followed by five digits: a valid Indian mobile number.
      const digits = String(randomInt(100_000)).padStart(5, "0");
      const [contact] = await tx
        .insert(contacts)
        .values({ ...profile, phone: `+9198000${digits}` })
        .onConflictDoNothing()
        .returning({ id: contacts.id });
      if (!contact) continue;
      return {
        contactId: contact.id,
        conversationId: await chatOf(tx, contact.id),
      };
    }
    throw new Error("No free number for a new visitor");
  });
}

/**
 * Opens a chat as someone new with a ready-made person's profile, so a case
 * starts clean for everyone who tries it. Their chat and tickets stay theirs.
 */
export async function startAsCopyOf(readyPhone: string) {
  const ready = readyMadePeople.find(
    ({ phone }) => phone === normalizePhone(readyPhone)
  );
  if (!ready) throw new Error(`Not a ready-made person: ${readyPhone}`);
  const { name, email, yearsOfExperience, currentRole, enrolled } = ready;
  const [program] = enrolled
    ? await getDb()
        .select({ id: programs.id })
        .from(programs)
        .where(eq(programs.name, enrolled.program))
    : [];
  return startAsNewVisitor({
    name,
    email,
    yearsOfExperience,
    currentRole,
    enrolledProgramId: program?.id,
    cohort: program && enrolled?.cohort,
  });
}

/** What a new visitor may start with: a profile, never a number or flags. */
export type NewProfile = Partial<
  Pick<
    typeof contacts.$inferInsert,
    | "name"
    | "email"
    | "yearsOfExperience"
    | "currentRole"
    | "enrolledProgramId"
    | "cohort"
  >
>;

/**
 * Saves a message from the contact. Saving the same id again changes nothing.
 * The sample chat takes no messages.
 */
export async function saveMessage(message: {
  id: string;
  conversationId: number;
  text: string;
}): Promise<"saved" | "not_found" | "sample"> {
  const db = getDb();
  const sample = await isSampleChat(message.conversationId);
  if (sample === null) return "not_found";
  if (sample) return "sample";
  await endLateTakeover(message.conversationId);
  await db
    .insert(messages)
    .values({ ...message, sender: "contact" })
    .onConflictDoNothing();
  return "saved";
}

/** Whether a chat is the sample one, or null if it doesn't exist. */
export async function isSampleChat(id: number) {
  const [chat] = await getDb()
    .select({ isSample: contacts.isSample })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(eq(conversations.id, id));
  return chat ? chat.isSample : null;
}

const wanted = alias(programs, "wanted");

/**
 * A conversation with its messages, its decision log, and what the team gets
 * from it: the person's leads and this chat's tickets. Null if it doesn't exist.
 */
export async function readConversation(id: number) {
  const db = getDb();
  const [[conversation], messageRows, decisionRows, callRows, ticketRows] =
    await Promise.all([
      db
        .select({
          id: conversations.id,
          contactId: conversations.contactId,
          createdAt: conversations.createdAt,
          asked: conversations.asked,
          wantsProgram: wanted.name,
          phone: contacts.phone,
          name: contacts.name,
          email: contacts.email,
          preferredPhone: contacts.preferredPhone,
          yearsOfExperience: contacts.yearsOfExperience,
          currentRole: contacts.currentRole,
          optedOutAt: contacts.optedOutAt,
          isSample: contacts.isSample,
          enrolledProgram: programs.name,
          cohort: contacts.cohort,
          ...controlColumns,
          /** The latest message to read along with. Empty if there is none. */
          toReadId: latestToRead,
        })
        .from(conversations)
        .innerJoin(contacts, eq(contacts.id, conversations.contactId))
        .leftJoin(programs, eq(programs.id, contacts.enrolledProgramId))
        .leftJoin(wanted, eq(wanted.id, conversations.programId))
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
      db
        .select()
        .from(tickets)
        .where(eq(tickets.conversationId, id))
        .orderBy(asc(tickets.id)),
    ]);
  if (!conversation) return null;
  const { botTakesOverAt, ...chat } = conversation;
  const [leadRows, words] = await Promise.all([
    db
      .select({
        program: programs.name,
        callTime: leads.callTime,
        messageId: leads.messageId,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .innerJoin(programs, eq(programs.id, leads.programId))
      .where(eq(leads.contactId, conversation.contactId))
      .orderBy(asc(leads.id)),
    db
      .select({ ticketId: ticketMessages.ticketId, text: messages.text })
      .from(ticketMessages)
      .innerJoin(messages, eq(messages.id, ticketMessages.messageId))
      .where(eq(messages.conversationId, id))
      .orderBy(asc(messages.position)),
  ]);
  return {
    ...chat,
    version: versionOf({
      messageCount: messageRows.length,
      endedCount: decisionRows.filter(({ outcome }) => outcome !== "working")
        .length,
      withTeam: chat.withTeam,
      botTakesOverAt,
    }),
    leads: leadRows,
    tickets: ticketRows.map((ticket) => ({
      ...ticket,
      number: ticketNumber(ticket.id),
      words: words
        .filter(({ ticketId }) => ticketId === ticket.id)
        .map(({ text }) => text),
    })),
    messages: messageRows,
    decisions: decisionRows.map((decision) => ({
      ...decision,
      calls: callRows.filter((call) => call.decisionId === decision.id),
    })),
  };
}

/**
 * Changes with every message, every decision that ends, such as a reading that
 * sends nothing, and every change of who has the chat.
 */
const versionOf = (chat: {
  messageCount: number;
  endedCount: number;
  withTeam: boolean;
  botTakesOverAt: string | null;
}) =>
  [
    chat.messageCount,
    chat.endedCount,
    chat.withTeam ? "team" : "bot",
    chat.botTakesOverAt ?? "",
  ].join("|");

/** What an open page asks every few seconds: whether the chat it shows is out of date. */
export async function latestInConversation(id: number) {
  const [found] = await getDb()
    .select({
      ...controlColumns,
      messageCount:
        sql<number>`(select count(*) from ${messages} as every where every.conversation_id = ${id})`.mapWith(
          Number
        ),
      endedCount:
        sql<number>`(select count(*) from ${decisions} as ended where ended.conversation_id = ${id} and ended.outcome <> 'working')`.mapWith(
          Number
        ),
    })
    .from(conversations)
    .where(eq(conversations.id, id));
  if (!found) return null;
  const { secondsLeft, ...changes } = found;
  return { version: versionOf(changes), secondsLeft };
}

/** The most conversations the list shows. Older ones still open by their link. */
export const LIST_LIMIT = 100;

/**
 * The chats with the latest activity first, like WhatsApp, with what each one
 * led to. A chat without messages counts from when it started.
 */
export async function listConversations() {
  const db = getDb();
  const lastActive = sql`coalesce((${db
    .select({ at: sql`max(${messages.createdAt})` })
    .from(messages)
    .where(
      eq(messages.conversationId, conversations.id)
    )}), ${conversations.createdAt})`;
  const lastMessage = db
    .select({ text: messages.text })
    .from(messages)
    .where(eq(messages.conversationId, conversations.id))
    .orderBy(desc(messages.position))
    .limit(1);
  const leadHere = db
    .select({ id: leads.id })
    .from(leads)
    .innerJoin(messages, eq(messages.id, leads.messageId))
    .where(eq(messages.conversationId, conversations.id));
  const ticketIds = db
    .select({
      ids: sql`coalesce(array_agg(${tickets.id} order by ${tickets.id}), '{}')`,
    })
    .from(tickets)
    .where(eq(tickets.conversationId, conversations.id));
  const found = await db
    .select({
      id: conversations.id,
      createdAt: conversations.createdAt,
      phone: contacts.phone,
      name: contacts.name,
      isSample: contacts.isSample,
      lastMessage: sql<string | null>`(${lastMessage})`,
      hasLead: sql<boolean>`exists (${leadHere})`,
      ticketIds: sql<string[]>`(${ticketIds})`,
      withTeam: teamHasIt,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .orderBy(desc(lastActive), desc(conversations.id))
    .limit(LIST_LIMIT);
  return found.map(({ ticketIds, ...chat }) => ({
    ...chat,
    // Postgres sends bigints as text, so they are read as numbers here.
    tickets: ticketIds.map((id) => ticketNumber(Number(id))),
  }));
}

/** The sample chat everyone sees first, or null before the seed has run. */
export async function sampleChatId() {
  const [chat] = await getDb()
    .select({ id: conversations.id })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(eq(contacts.isSample, true))
    .orderBy(asc(conversations.id))
    .limit(1);
  return chat?.id ?? null;
}

/** How many leads and open tickets there are, for the top bar. */
export async function countLeadsAndTickets() {
  const [row] = await getDb()
    .select({
      leads: sql<number>`(select count(*) from ${leads})`.mapWith(Number),
      tickets:
        sql<number>`(select count(*) from ${tickets} where ${tickets.closedAt} is null)`.mapWith(
          Number
        ),
    })
    .from(sql`(select 1) as one`);
  return row;
}

/** The exact request and answer of one LLM call, or null. */
export async function readCall(id: number) {
  const [call] = await getDb()
    .select({ prompt: llmCalls.prompt, answer: llmCalls.answer })
    .from(llmCalls)
    .where(eq(llmCalls.id, id));
  return call ?? null;
}
