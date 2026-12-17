import { randomUUID } from "node:crypto";
import { and, desc, eq, exists, isNotNull, sql } from "drizzle-orm";
import { NUDGE_LIMIT } from "@/limits";
import { getDb } from ".";
import {
  contacts,
  conversations,
  decisions,
  leads,
  messages,
  programs,
} from "./schema";

type Db = ReturnType<typeof getDb>;
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The answers offered under every nudge. Typing works too. */
export const NUDGE_ANSWERS = [
  "Yes, I'm interested",
  "Maybe later",
  "No, thanks",
];

/** Why the team may not nudge someone, in words for the page. */
export const NUDGE_BLOCKED = {
  enrolled: "Enrolled learner",
  opted_out: "Asked not to be called",
  said_no: "Said no to a nudge",
  unanswered: "Nudge not answered yet",
  no_program: "Hasn't asked about a program",
  lead_exists: "Already a lead for this program",
} as const;
export type NudgeBlocked = keyof typeof NUDGE_BLOCKED;

/** The message the team can send as it is, or change first. */
export function defaultNudgeText(name: string | null, program: string) {
  const firstName = name?.trim().split(/\s+/)[0];
  const hi = firstName ? `Hi ${firstName}` : "Hi";
  return `${hi}, you asked us about ${program} earlier. Are you still interested? I can help you get started and set up a call with our team. If not, just say so and we won't message you again.`;
}

/**
 * Whether the team may nudge this contact, and about which program. Null if
 * there is no such contact.
 */
export async function nudgeFor(contactId: number) {
  const found = await check(getDb(), contactId);
  if (!found?.ok) return found;
  const { name, program } = found;
  return {
    ok: true as const,
    program: program.name,
    text: defaultNudgeText(name, program.name),
  };
}

/**
 * Starts a chat with the nudge, sent as written. The program comes from their
 * record, never from the text. Returns why not, if they can't be nudged.
 */
export async function sendNudge(contactId: number, text: string) {
  if (text.trim() === "" || text.length > NUDGE_LIMIT) {
    throw new Error(`A nudge needs 1 to ${NUDGE_LIMIT} characters`);
  }
  return getDb().transaction(async (tx) => {
    // Two nudges sent at once wait here for each other, so only one is sent.
    const found = await check(tx, contactId, { lock: true });
    if (!found?.ok) return found;
    const [conversation] = await tx
      .insert(conversations)
      .values({
        contactId,
        lastProgramId: found.program.id,
        // The nudge offers a call, so a detail they send means yes.
        asked: ["call_offer"],
        nudgedAt: new Date(),
      })
      .returning({ id: conversations.id });
    // A bot message is answered by its decision. This one made no LLM call.
    const [decision] = await tx
      .insert(decisions)
      .values({ conversationId: conversation.id, outcome: "replied" })
      .returning({ id: decisions.id });
    await tx.insert(messages).values({
      id: randomUUID(),
      conversationId: conversation.id,
      sender: "bot",
      text,
      choices: NUDGE_ANSWERS,
      decisionId: decision.id,
    });
    return { ok: true as const, conversationId: conversation.id };
  });
}

const blocked = (reason: NudgeBlocked) => ({ ok: false as const, reason });

async function check(
  db: Db | Transaction,
  contactId: number,
  { lock = false } = {}
) {
  const query = db.select().from(contacts).where(eq(contacts.id, contactId));
  const [person] = await (lock ? query.for("update") : query);
  if (!person) return null;
  if (person.enrolledProgramId !== null) return blocked("enrolled");
  if (person.optedOutAt) return blocked("opted_out");
  if (person.nudgeDeclinedAt) return blocked("said_no");
  if (await hasUnansweredNudge(db, contactId)) return blocked("unanswered");
  const program = await lastProgram(db, contactId);
  if (!program) return blocked("no_program");
  const [lead] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(
      and(eq(leads.contactId, contactId), eq(leads.programId, program.id))
    );
  if (lead) return blocked("lead_exists");
  return { ok: true as const, name: person.name, program };
}

/** The program they last asked about or want to join, from their latest chat that has one. */
async function lastProgram(db: Db | Transaction, contactId: number) {
  const programId = sql`coalesce(${conversations.lastProgramId}, ${conversations.programId})`;
  const [found] = await db
    .select({ id: programs.id, name: programs.name })
    .from(conversations)
    .innerJoin(programs, eq(programs.id, programId))
    .where(eq(conversations.contactId, contactId))
    .orderBy(desc(conversations.id))
    .limit(1);
  return found ?? null;
}

/** A nudge they haven't written anything after. */
async function hasUnansweredNudge(db: Db | Transaction, contactId: number) {
  const [found] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.contactId, contactId),
        isNotNull(conversations.nudgedAt),
        sql`not ${exists(
          db
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(
                eq(messages.conversationId, conversations.id),
                eq(messages.sender, "contact")
              )
            )
        )}`
      )
    )
    .limit(1);
  return found !== undefined;
}
