import { z } from "zod";
import type { contacts } from "@/db/schema";
import { normalizePhone, phoneToCall } from "@/phone";
import { hasPassed } from "./call-times";
import {
  decideTickets,
  type TicketStep,
  type VagueIssue,
} from "./decide-tickets";
import type { Facts } from "./facts";
import { programsForACall, type Situation } from "./situation";
import type { Understanding } from "./understand";

type Contact = typeof contacts.$inferSelect;

/**
 * Questions the bot may ask only once in a chat. A call is offered up to twice.
 * The second time, or a no, means no_more_call_offers.
 */
export type Asked =
  "call_offer" | "no_more_call_offers" | "vague_issue" | "enrolled_with";

/** Something they gave that we won't save, so the bot asks again. */
export type Rejected = {
  detail: "email" | "phone" | "yearsOfExperience" | "callTime";
  written: string;
};

/** What our code will do. This step only calculates: no database, no LLM. */
export type Decision = {
  /** Only valid details that differ from what we have. */
  profile: Partial<
    Pick<
      Contact,
      "name" | "email" | "preferredPhone" | "yearsOfExperience" | "currentRole"
    >
  >;
  rejected: Rejected[];
  /** The program they want to join, if they have said so in this chat. */
  programId: number | null;
  /** A time for the call they chose just now. */
  callTime: string | null;
  /** The same, or one they chose earlier in this chat that is still ahead. */
  knownCallTime: string | null;
  /** The question for details to add to the reply, if now is the time for it. */
  detailsQuestion: string | null;
  /** What that question counts as. Null while they are joining. */
  offer: "call_offer" | "no_more_call_offers" | null;
  /** They don't want the call, so we stop asking. */
  endsCallOffers: boolean;
  /** The program they last asked about. Null if it was about several at once. */
  lastProgramId: number | null;
  /** What they asked about being called. Null if they said nothing about it. */
  contactWish: "dont_call" | "call_again" | null;
  /** A no after the team nudged them, so they are never nudged again. */
  saysNoToNudge: boolean;
  tickets: TicketStep[];
  /** An issue the draft asks about, which we may do only once. */
  vagueIssue: VagueIssue | null;
  /** The number or email they say they enrolled with, for their tickets. */
  enrolledWith: string | null;
  /** They are joining a program, so a rewritten reply asks what is missing. */
  isJoining: boolean;
  /** A detail they say is wrong, so it no longer counts as given. */
  wrongDetail: Understanding["wrongDetail"];
  /** The message to point to if this reply creates a lead. */
  completedBy: string;
};

const MAX_YEARS = 60;
const MAX_LENGTH = 100;

export const isEmail = (text: string) => z.email().safeParse(text).success;

const plain = (text: string) => text.toLowerCase().replace(/[\s-]/g, "");

/** Someone whose details we all have was only asked for a yes. */
const asksForDetails = (person: Contact) =>
  !person.name ||
  !person.email ||
  !person.currentRole ||
  person.yearsOfExperience === null;

const oneOf = (programs: { id: number }[]) =>
  programs.length === 1 ? programs[0].id : null;

/** An older log may lack a field that was added since. */
const gave = (facts: Facts, detail: keyof Facts["details"]) =>
  (facts.details?.[detail] ?? null) !== null;

/**
 * What they said later wins, also if these messages are read after those. A wish
 * to be called or left alone gives way to a later one, whichever it was.
 */
function withoutOutdated(
  understood: Understanding,
  since: Facts[]
): Understanding {
  if (since.length === 0) return understood;
  const details = { ...understood.details };
  for (const later of since) {
    for (const key of Object.keys(details) as (keyof typeof details)[]) {
      if (gave(later, key) || later.wrongDetail === key) {
        Object.assign(details, { [key]: null });
      }
    }
  }
  const saidAWish = since.some(
    (later) =>
      later.wantsProgram ||
      later.callTime ||
      later.noLongerInterested ||
      later.optsOut
  );
  const namedPrograms = since.some(({ programs }) => programs?.length);
  const { wrongDetail } = understood;
  return {
    ...understood,
    details,
    ...(saidAWish && {
      wantsProgram: null,
      callTime: null,
      noLongerInterested: false,
      optsOut: false,
      declinesCall: false,
    }),
    ...(namedPrograms && { programs: [] }),
    // They may have given the right one since.
    wrongDetail: since.some((later) => wrongDetail && gave(later, wrongDetail))
      ? null
      : wrongDetail,
  };
}

export function decide(written: Understanding, situation: Situation): Decision {
  const understood = withoutOutdated(written, situation.saidSince);
  const { details, wantsProgram, asksWhichProgram } = understood;
  const { person, programs, now, newMessages } = situation;
  const { newEnrolledWith, ...tickets } = decideTickets(understood, situation);
  /** A number or email given for a ticket isn't one to contact them on. */
  const isForTicket = (written: string) => {
    if (!newEnrolledWith) return false;
    const number = normalizePhone(written);
    return (
      plain(newEnrolledWith).includes(plain(written)) ||
      (number !== null && number === normalizePhone(newEnrolledWith))
    );
  };
  const profile: Decision["profile"] = {};
  const rejected: Rejected[] = [];

  const name = details.name?.trim().slice(0, MAX_LENGTH);
  if (name) profile.name = name;

  const currentRole = details.currentRole?.trim().slice(0, MAX_LENGTH);
  if (currentRole) profile.currentRole = currentRole;

  const email = details.email?.trim();
  if (email && !isForTicket(email)) {
    if (isEmail(email)) profile.email = email;
    else rejected.push({ detail: "email", written: email });
  }

  const phone = details.phone?.trim();
  if (phone && !isForTicket(phone)) {
    const number = normalizePhone(phone);
    if (!number) rejected.push({ detail: "phone", written: phone });
    else if (number !== phoneToCall(person)) {
      profile.preferredPhone = number;
    }
  }

  const years = details.yearsOfExperience;
  if (years !== null) {
    // The column keeps one decimal, such as 2.5.
    if (years >= 0 && years <= MAX_YEARS) {
      profile.yearsOfExperience = Math.round(years * 10) / 10;
    } else {
      rejected.push({ detail: "yearsOfExperience", written: String(years) });
    }
  }

  let callTime = understood.callTime?.trim().slice(0, MAX_LENGTH) || null;
  if (callTime && hasPassed(callTime, now)) {
    rejected.push({ detail: "callTime", written: callTime });
    callTime = null;
  }

  const givesDetail = Object.keys(profile).length + rejected.length > 0;
  for (const key of Object.keys(profile) as (keyof typeof profile)[]) {
    if (profile[key] === person[key]) delete profile[key];
  }
  const { noLongerInterested, optsOut, wrongDetail } = understood;
  const declinesCall = understood.declinesCall || noLongerInterested || optsOut;
  // There is never a lead for the program they are already in.
  const wanted = programs.find(
    ({ id, name }) => name === wantsProgram && id !== person.enrolledProgramId
  );
  const earlier =
    noLongerInterested || optsOut
      ? { programId: null, callTime: null }
      : situation;
  const stillAhead =
    earlier.callTime && !hasPassed(earlier.callTime, now)
      ? earlier.callTime
      : null;

  // Several messages can come in at once, such as the details and then "thanks".
  const given = [...Object.values(details), wantsProgram]
    .filter((value) => value !== null)
    .map((value) => String(value).toLowerCase());
  const completedBy =
    newMessages.findLast(({ text }) =>
      given.some((value) => text.toLowerCase().includes(value))
    ) ?? newMessages.at(-1)!;

  const hasProblem =
    understood.needs.includes("problem") || understood.issues.length > 0;
  const asksQuestion = understood.needs.includes("program_question");
  // A nudge offers a call, so their answer to it is an answer to the offer.
  const wasAsked =
    situation.asked.includes("call_offer") || situation.answeringNudge;
  const forACall = programsForACall(situation);
  const named = programs.filter(({ name }) =>
    understood.programs.includes(name)
  );
  const lastProgramId =
    named.length === 0 ? situation.lastProgramId : oneOf(named);
  // A detail they give after we asked for it means yes, also if the form misses
  // that. Without the program there would never be a lead. With a question or a
  // problem it may only explain that, so we ask again later.
  const saysYes =
    wasAsked &&
    givesDetail &&
    asksForDetails(person) &&
    !declinesCall &&
    !hasProblem &&
    !asksQuestion;
  const accepted = saysYes
    ? forACall.find(({ id }) => id === lastProgramId)
    : undefined;
  const wantedId = wanted?.id ?? earlier.programId ?? accepted?.id ?? null;
  const programId = wantedId === person.enrolledProgramId ? null : wantedId;

  const contactWish = optsOut
    ? "dont_call"
    : wanted || callTime
      ? "call_again"
      : null;
  const isOpen = (id: number | null) => forACall.some((it) => it.id === id);
  const isJoining =
    wanted !== undefined ||
    asksWhichProgram ||
    // Answering a question on the way there.
    (programId !== null &&
      (newEnrolledWith !== null || Object.keys(profile).length > 0));
  /** Their first question about a program, when we haven't asked yet. */
  const isFirstTime =
    !wasAsked &&
    !isOpen(programId) &&
    named.some(({ id }) => isOpen(id)) &&
    // Their problem may name a program too.
    (!hasProblem || asksQuestion);
  /** They ignored the question, and now have no more of their own. */
  const isLastTime =
    (wasAsked || isOpen(programId)) &&
    (isOpen(programId) ||
      isOpen(lastProgramId) ||
      (programId === null && lastProgramId === null)) &&
    tickets.tickets.length + situation.tickets.length === 0 &&
    understood.needs.length > 0 &&
    understood.needs.every((need) => need === "small_talk");
  const mayOffer =
    !person.optedOutAt && !situation.asked.includes("no_more_call_offers");
  const asksToJoin = isJoining && isOpen(programId);
  const isTimeToAsk =
    !declinesCall &&
    !asksWhichProgram &&
    (asksToJoin ||
      (wrongDetail !== null && (isOpen(programId) || mayOffer)) ||
      (mayOffer && (isFirstTime || isLastTime)));

  return {
    profile,
    rejected,
    programId,
    callTime,
    knownCallTime: callTime ?? stillAhead,
    detailsQuestion: (isTimeToAsk && understood.detailsQuestion.trim()) || null,
    offer: asksToJoin
      ? null
      : isFirstTime
        ? "call_offer"
        : "no_more_call_offers",
    // A no before we asked anything isn't about the call.
    endsCallOffers: declinesCall && (wasAsked || situation.programId !== null),
    lastProgramId,
    contactWish,
    saysNoToNudge:
      situation.nudgedAt !== null && (noLongerInterested || optsOut),
    ...tickets,
    isJoining,
    wrongDetail,
    completedBy: completedBy.id,
  };
}
