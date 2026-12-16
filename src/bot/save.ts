import { eq } from "drizzle-orm";
import { contacts, conversations, leads } from "@/db/schema";
import { formatPhone, phoneToCall } from "@/phone";
import { createLead, type Missing } from "./create-lead";
import type { Decision, Rejected } from "./decide";
import type { Situation } from "./situation";
import type { Transaction } from "./turn";

/** What our code did, for the decision log and for the reply. */
export type Done = {
  saved: string[];
  rejected: Rejected[];
  /** What a lead for the program they want still needs. */
  missing: Missing[];
  /** A lead this reply created, or found although it didn't know of one. */
  lead: LeadResult | null;
  /** A call time added to a lead that was already there. */
  callTime: string | null;
};

type LeadResult = { program: string } & (
  | { status: "already_there" }
  | {
      status: "created";
      name: string;
      email: string;
      phone: string;
      yearsOfExperience: number;
      currentRole: string;
      callTime: string | null;
    }
);
export type CreatedLead = Extract<LeadResult, { status: "created" }>;

/** Saves the decision, and creates the lead if that makes it complete. */
export async function save(
  tx: Transaction,
  { conversationId, person, programs, unanswered, leads: known }: Situation,
  decision: Decision
): Promise<Done> {
  const { profile, rejected, programId, callTime } = decision;
  const saved = Object.keys(profile);
  if (saved.length > 0) {
    await tx.update(contacts).set(profile).where(eq(contacts.id, person.id));
  }
  await tx
    .update(conversations)
    .set({
      programId,
      callTime: decision.knownCallTime,
      asked: decision.asked,
    })
    .where(eq(conversations.id, conversationId));

  const done: Done = {
    saved,
    rejected,
    missing: [],
    lead: null,
    callTime: null,
  };
  const isUnanswered = (messageId: string) =>
    unanswered.some(({ id }) => id === messageId);
  // In a new chat, a time without a program is about their latest lead.
  let lead = known.findLast(
    (lead) => programId === null || lead.programId === programId
  );

  // A lead made by a message that is still unanswered was never read back:
  // the reply was lost after the lead was saved.
  if (!lead || programId === null || isUnanswered(lead.messageId)) {
    const result = await createLead(tx, {
      contactId: person.id,
      programId,
      messageId: decision.completedBy,
      callTime: decision.knownCallTime,
    });
    if (result.status === "incomplete") {
      done.missing = result.missing;
    } else {
      lead = result.lead;
      const program = programs.find(({ id }) => id === lead!.programId)!.name;
      done.lead =
        result.status === "created" || isUnanswered(lead.messageId)
          ? createdLead(program, result.person, lead.callTime)
          : { status: "already_there", program };
    }
  }

  if (callTime && lead && lead.callTime !== callTime) {
    await tx.update(leads).set({ callTime }).where(eq(leads.id, lead.id));
    done.callTime = callTime;
  }
  return done;
}

/** A lead has all six details, so none of these is empty. */
const createdLead = (
  program: string,
  person: typeof contacts.$inferSelect,
  callTime: string | null
): CreatedLead => ({
  status: "created",
  program,
  name: person.name!,
  email: person.email!,
  phone: formatPhone(phoneToCall(person)),
  yearsOfExperience: person.yearsOfExperience!,
  currentRole: person.currentRole!,
  callTime,
});

/** Whether something happened that the draft couldn't know (ADR 0002). */
export const changesTheReply = ({ rejected, lead, callTime }: Done) =>
  rejected.length > 0 || lead !== null || callTime !== null;
