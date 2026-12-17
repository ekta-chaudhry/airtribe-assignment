import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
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

/** Who to nudge, and about which program. Without one, the one they mentioned last. */
export type NudgeTarget = { contactId: number; programId?: number | null };

/**
 * Whether the team may nudge this contact, and about which program. Null if
 * there is no such contact.
 */
export async function nudgeFor(contactId: number, programId?: number | null) {
  const [found] = await nudgesFor([{ contactId, programId }]);
  return found;
}

/** The same for each row of a list, in a few queries whatever its length. */
export async function nudgesFor(targets: NudgeTarget[]) {
  const checked = await check(getDb(), targets);
  return checked.map((found) =>
    found?.ok
      ? {
          ok: true as const,
          program: found.program.name,
          text: defaultNudgeText(found.name, found.program.name),
        }
      : found
  );
}

/**
 * Starts a chat with the nudge, sent as written. The program comes from their
 * record, never from the text. Returns why not, if they can't be nudged.
 */
export async function sendNudge(target: NudgeTarget, text: string) {
  return getDb().transaction(async (tx) => {
    // Two nudges sent at once wait here for each other, so only one is sent.
    await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(eq(contacts.id, target.contactId))
      .for("update");
    const [found] = await check(tx, [target]);
    if (!found?.ok) return found;
    const [conversation] = await tx
      .insert(conversations)
      .values({
        contactId: target.contactId,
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

/** The rules, for each target in order. */
async function check(db: Db | Transaction, targets: NudgeTarget[]) {
  const ids = [...new Set(targets.map(({ contactId }) => contactId))];
  if (ids.length === 0) return [];
  const programId =
    sql<number>`coalesce(${conversations.lastProgramId}, ${conversations.programId})`.mapWith(
      Number
    );
  const [people, waiting, latest, mentioned, theirLeads, allPrograms] =
    await Promise.all([
      db.select().from(contacts).where(inArray(contacts.id, ids)),
      // A nudge they haven't written anything after.
      db
        .selectDistinct({ contactId: conversations.contactId })
        .from(conversations)
        .where(
          and(
            inArray(conversations.contactId, ids),
            isNotNull(conversations.nudgedAt),
            sql`not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.sender} = 'contact')`
          )
        ),
      // The program they mentioned last, from their latest chat that has one.
      db
        .selectDistinctOn([conversations.contactId], {
          contactId: conversations.contactId,
          programId,
        })
        .from(conversations)
        .where(and(inArray(conversations.contactId, ids), isNotNull(programId)))
        .orderBy(conversations.contactId, desc(conversations.id)),
      // Every program they asked about or wanted to join.
      db
        .select({
          contactId: conversations.contactId,
          lastProgramId: conversations.lastProgramId,
          programId: conversations.programId,
        })
        .from(conversations)
        .where(
          and(
            inArray(conversations.contactId, ids),
            or(
              isNotNull(conversations.lastProgramId),
              isNotNull(conversations.programId)
            )
          )
        ),
      db
        .select({ contactId: leads.contactId, programId: leads.programId })
        .from(leads)
        .where(inArray(leads.contactId, ids)),
      db.select({ id: programs.id, name: programs.name }).from(programs),
    ]);

  return targets.map(({ contactId, programId: chosen }) => {
    const person = people.find(({ id }) => id === contactId);
    if (!person) return null;
    if (person.enrolledProgramId !== null) return blocked("enrolled");
    if (person.optedOutAt) return blocked("opted_out");
    if (person.nudgeDeclinedAt) return blocked("said_no");
    if (waiting.some((row) => row.contactId === contactId)) {
      return blocked("unanswered");
    }
    const wanted =
      chosen ?? latest.find((row) => row.contactId === contactId)?.programId;
    const wasMentioned = mentioned.some(
      (row) =>
        row.contactId === contactId &&
        (row.lastProgramId === wanted || row.programId === wanted)
    );
    const program = allPrograms.find(({ id }) => id === wanted);
    if (!program || !wasMentioned) return blocked("no_program");
    const hasLead = theirLeads.some(
      (lead) => lead.contactId === contactId && lead.programId === program.id
    );
    if (hasLead) return blocked("lead_exists");
    return { ok: true as const, name: person.name, program };
  });
}
