import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { contacts, conversations, leads, messages } from "@/db/schema";
import { formatPhone, phoneToCall } from "@/phone";
import { createLead, type Missing } from "./create-lead";
import type { Asked, Decision, Rejected } from "./decide";
import type { Situation } from "./situation";
import { saveTickets, type TicketResult } from "./save-tickets";
import type { Transaction } from "./turn";

/** What our code did, for the decision log and for the reply. */
export type Done = Saved & Question;

/** What our code saved, refused or created. */
type Saved = {
  /** The tickets this reply created or added to. */
  tickets: TicketResult[];
  saved: string[];
  rejected: Rejected[];
  /** What a lead for the program they want still needs. */
  missing: Missing[];
  /** A lead this reply created, or found although it didn't know of one. */
  lead: LeadResult | null;
  /** Details they changed after there was a lead, with the new value. */
  corrected: Corrected[];
  /** They said no after the team nudged them. */
  saidNoToNudge: boolean;
  /** Set if they asked not to be called, so the reply can't promise a call. */
  optedOut: "now" | "before" | null;
  /** A call time added to a lead that was already there. */
  callTime: string | null;
};

/** What our code makes the reply ask. */
type Question = {
  /** What this reply asks that may be asked only once in a chat. */
  asks: Asked[];
  /** Our code adds the question for details that the first call wrote. */
  addsDetailsQuestion: boolean;
  /** What a rewritten reply asks for, so they can join this program. */
  asksToJoin: { program: string | null; details: Missing[] } | null;
};

/** Reading along sends nothing, so it asks nothing. */
export const ASKS_NOTHING: Question = {
  asks: [],
  addsDetailsQuestion: false,
  asksToJoin: null,
};

export type Corrected = { detail: Exclude<Missing, "program">; value: string };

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
  decision: Decision,
  decisionId: number
): Promise<Saved> {
  const { conversationId, person, programs, newMessages } = situation;
  const { profile, rejected, programId, callTime } = decision;
  const saved = Object.keys(profile);
  const changes: Partial<typeof contacts.$inferInsert> = { ...profile };
  // A detail they say is wrong counts as missing, so no lead is made with it.
  const { wrongDetail } = decision;
  if (
    wrongDetail &&
    !(wrongDetail in profile) &&
    person[wrongDetail] !== null
  ) {
    changes[wrongDetail] = null;
  }
  const { contactWish } = decision;
  if (contactWish === "dont_call" && !person.optedOutAt) {
    changes.optedOutAt = new Date();
  }
  if (contactWish === "call_again" && person.optedOutAt) {
    changes.optedOutAt = null;
  }
  // Unlike asking not to be called, this never clears.
  if (decision.saysNoToNudge && !person.nudgeDeclinedAt) {
    changes.nudgeDeclinedAt = new Date();
  }
  if (Object.keys(changes).length > 0) {
    await tx.update(contacts).set(changes).where(eq(contacts.id, person.id));
  }
  await tx
    .update(conversations)
    .set({
      programId,
      callTime: decision.knownCallTime,
      // One that waited for their answer to the bot is on a ticket now.
      ...(situation.mode === "reply" && { vagueIssue: null }),
    })
    .where(eq(conversations.id, conversationId));

  const done: Saved = {
    tickets: await saveTickets(tx, situation, decision),
    saved,
    rejected,
    missing: [],
    lead: null,
    corrected: [],
    saidNoToNudge: decision.saysNoToNudge,
    optedOut:
      contactWish === "dont_call"
        ? "now"
        : person.optedOutAt && !contactWish
          ? "before"
          : null,
    callTime: null,
  };
  const isNew = (messageId: string) =>
    newMessages.some(({ id }) => id === messageId);
  // A time without a program they want to join is about their latest lead.
  let lead = situation.leads.findLast(
    (lead) => programId === null || lead.programId === programId
  );

  // A lead made by a message that is still unanswered was never read back:
  // the reply was lost after the lead was saved.
  if (!lead || programId === null || isNew(lead.messageId)) {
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
        result.status === "created" || isNew(lead.messageId)
          ? createdLead(program, result.person, lead.callTime)
          : { status: "already_there", program };
    }
  }

  // A lead created just now is read back with every detail.
  if (situation.leads.length > 0 && done.lead?.status !== "created") {
    done.corrected = correctedDetails(profile);
  }

  if (callTime && lead && lead.callTime !== callTime) {
    await tx.update(leads).set({ callTime }).where(eq(leads.id, lead.id));
    done.callTime = callTime;
  }
  // Read now. The messages may still have no answer, or get one from the team.
  await markRead(tx, newMessages, decisionId);
  return done;
}

/** Unless a nudge sent during the LLM call was about another program. */
export const lastProgramAfter = (
  { lastProgramId: before }: Situation,
  { lastProgramId: after }: Decision
) =>
  sql`case when ${conversations.lastProgramId} is not distinct from ${before}::bigint then ${after}::bigint else ${conversations.lastProgramId} end`;

/** Notes which decision's LLM read these messages. The first one stays. */
export const markRead = (
  tx: Transaction,
  read: { id: string }[],
  decisionId: number
) =>
  tx
    .update(messages)
    .set({ readBy: decisionId })
    .where(
      and(
        inArray(
          messages.id,
          read.map(({ id }) => id)
        ),
        isNull(messages.readBy)
      )
    );

/**
 * The draft asks its own questions. A rewritten reply asks one thing, so that
 * we know what they answer: an email could be for a ticket or for a lead.
 */
export function nextQuestion(
  done: Saved,
  { person, asked, programs, tickets }: Situation,
  {
    vagueIssue,
    detailsQuestion,
    offer,
    enrolledWith,
    isJoining,
    programId,
    wrongDetail,
  }: Decision
): Question {
  const ask = (...asks: Asked[]) => ({
    asks,
    addsDetailsQuestion: false,
    asksToJoin: null,
  });
  const askForDetails = () => {
    if (!detailsQuestion) return ask();
    return { ...ask(...(offer ? [offer] : [])), addsDetailsQuestion: true };
  };
  // Problems come first.
  if (vagueIssue) return ask("vague_issue");
  if (!changesTheReply(done)) return askForDetails();

  const asksAgain = done.rejected.length > 0;
  const hasTicket = done.tickets.length > 0 || tickets.length > 0;
  if (
    hasTicket &&
    !asksAgain &&
    !person.enrolledProgramId &&
    !enrolledWith &&
    !asked.includes("enrolled_with")
  ) {
    return ask("enrolled_with");
  }
  if (asksAgain || done.lead) return ask();
  // They asked not to be called, so we ask for nothing a call needs.
  if (isJoining && done.missing.length > 0 && done.optedOut !== "now") {
    const program = programs.find(({ id }) => id === programId)?.name ?? null;
    // The one they say is wrong first.
    const missing = [...done.missing].sort(
      (a, b) => Number(b === wrongDetail) - Number(a === wrongDetail)
    );
    const details = program ? missing.slice(0, 2) : [];
    return { ...ask(), asksToJoin: { program, details } };
  }
  return askForDetails();
}

function correctedDetails(profile: Decision["profile"]): Corrected[] {
  const { name, email, preferredPhone, yearsOfExperience, currentRole } =
    profile;
  const values = {
    name,
    email,
    phone: preferredPhone && formatPhone(preferredPhone),
    yearsOfExperience: yearsOfExperience?.toString(),
    currentRole,
  };
  return (Object.keys(values) as (keyof typeof values)[]).flatMap((detail) => {
    const value = values[detail];
    return value ? [{ detail, value }] : [];
  });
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
export const changesTheReply = ({
  tickets,
  rejected,
  lead,
  corrected,
  callTime,
  optedOut,
}: Saved) =>
  tickets.length > 0 ||
  rejected.length > 0 ||
  corrected.length > 0 ||
  lead !== null ||
  callTime !== null ||
  optedOut === "now";
