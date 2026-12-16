import { eq } from "drizzle-orm";
import { contacts, conversations, leads } from "@/db/schema";
import { formatPhone } from "@/phone";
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
  situation: Situation,
  { profile, rejected, programId, callTime }: Decision
): Promise<Done> {
  const { conversationId, person, programs, unanswered } = situation;
  const saved = Object.keys(profile);
  if (saved.length > 0) {
    await tx.update(contacts).set(profile).where(eq(contacts.id, person.id));
  }
  await tx
    .update(conversations)
    .set({ programId, callTime: callTime ?? situation.callTime })
    .where(eq(conversations.id, conversationId));

  const done: Done = {
    saved,
    rejected,
    missing: [],
    lead: null,
    callTime: null,
  };
  // In a new chat, a time without a program is about their latest lead.
  let leadId = situation.leads.findLast(
    (lead) => programId === null || lead.programId === programId
  )?.id;

  if (!situation.leads.some((lead) => lead.programId === programId)) {
    const result = await createLead(tx, {
      contactId: person.id,
      programId,
      messageId: unanswered.at(-1)!.id,
      callTime: callTime ?? situation.callTime,
    });
    const program = programs.find(({ id }) => id === programId)?.name;
    if (result.status === "incomplete") {
      done.missing = result.missing;
    } else if (result.status === "already_there") {
      leadId = result.leadId;
      done.lead = { status: "already_there", program: program! };
    } else {
      const { name, email, yearsOfExperience, currentRole } = result.person;
      return {
        ...done,
        lead: {
          status: "created",
          program: program!,
          // A lead has all six details, so none of these is empty.
          name: name!,
          email: email!,
          phone: formatPhone(
            result.person.preferredPhone ?? result.person.phone
          ),
          yearsOfExperience: yearsOfExperience!,
          currentRole: currentRole!,
          callTime: callTime ?? situation.callTime,
        },
      };
    }
  }

  if (callTime && leadId !== undefined) {
    await tx.update(leads).set({ callTime }).where(eq(leads.id, leadId));
    done.callTime = callTime;
  }
  return done;
}

/** Whether something happened that the draft couldn't know (ADR 0002). */
export const changesTheReply = ({ rejected, lead, callTime }: Done) =>
  rejected.length > 0 || lead !== null || callTime !== null;
