import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from ".";
import { lastProgramId } from "./leads";
import {
  contacts,
  conversations,
  decisions,
  leads,
  messages,
  programs,
} from "./schema";
import { lockChat, teamHasIt } from "./takeover";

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
  with_team: "The team has this chat",
  unanswered: "Nudge not answered yet",
  no_program: "Hasn't asked about a program",
  lead_exists: "Already a lead for this program",
} as const;
export type NudgeBlocked = keyof typeof NUDGE_BLOCKED;

/** The message the team can send as it is, or change first. */
export function defaultNudgeText(name: string | null, program: string) {
  const firstName = name?.trim().split(/\s+/)[0];
  const hi = firstName ? `Hi ${firstName}` : "Hi";
  return `${hi}, you asked us about the ${program} program earlier. Are you still interested? I can help you get started and set up a call with our team. If not, just say so and we won't message you again.`;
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
 * Posts the nudge in their chat, sent as written. The program comes from their
 * record, never from the text. Returns why not, if they can't be nudged.
 */
export async function sendNudge(target: NudgeTarget, text: string) {
  return getDb().transaction(async (tx) => {
    const [chat] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.contactId, target.contactId));
    // Two nudges sent at once wait here for each other, so only one is sent,
    // and nobody can take the chat over in between.
    if (chat) await lockChat(tx, chat.id);
    const [found] = await check(tx, [target]);
    if (!found?.ok) return found;
    const conversationId = chat.id;
    // The chat is now about the program the team wrote about.
    await tx
      .update(conversations)
      .set({ lastProgramId: found.program.id, nudgedAt: new Date() })
      .where(eq(conversations.id, conversationId));
    // A bot message is answered by its decision. This one made no LLM call.
    const [decision] = await tx
      .insert(decisions)
      .values({ conversationId, outcome: "replied", isNudge: true })
      .returning({ id: decisions.id });
    await tx.insert(messages).values({
      id: randomUUID(),
      conversationId,
      sender: "bot",
      text,
      choices: NUDGE_ANSWERS,
      decisionId: decision.id,
    });
    return { ok: true as const, conversationId };
  });
}

const blocked = (reason: NudgeBlocked) => ({ ok: false as const, reason });

/** The rules, for each target in order. */
async function check(db: Db | Transaction, targets: NudgeTarget[]) {
  const ids = [...new Set(targets.map(({ contactId }) => contactId))];
  if (ids.length === 0) return [];
  const [people, waiting, chats, theirLeads, allPrograms] = await Promise.all([
    db.select().from(contacts).where(inArray(contacts.id, ids)),
    // A nudge they haven't written anything after.
    db
      .selectDistinct({ contactId: conversations.contactId })
      .from(messages)
      .innerJoin(decisions, eq(decisions.id, messages.decisionId))
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(
        and(
          inArray(conversations.contactId, ids),
          eq(decisions.isNudge, true),
          sql`not exists (select 1 from ${messages} as later where later.conversation_id = ${messages.conversationId} and later.sender = 'contact' and later.position > ${messages.position})`
        )
      ),
    // The programs they asked about last or want to join.
    db
      .select({
        contactId: conversations.contactId,
        latestProgramId: lastProgramId,
        lastProgramId: conversations.lastProgramId,
        programId: conversations.programId,
        withTeam: teamHasIt,
      })
      .from(conversations)
      .where(inArray(conversations.contactId, ids)),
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
    const chat = chats.find((row) => row.contactId === contactId);
    if (chat?.withTeam) return blocked("with_team");
    if (waiting.some((row) => row.contactId === contactId)) {
      return blocked("unanswered");
    }
    const wanted = chosen ?? chat?.latestProgramId;
    const wasMentioned =
      chat !== undefined &&
      (chat.lastProgramId === wanted || chat.programId === wanted);
    const program = allPrograms.find(({ id }) => id === wanted);
    if (!program || !wasMentioned) return blocked("no_program");
    const hasLead = theirLeads.some(
      (lead) => lead.contactId === contactId && lead.programId === program.id
    );
    if (hasLead) return blocked("lead_exists");
    return { ok: true as const, name: person.name, program };
  });
}
