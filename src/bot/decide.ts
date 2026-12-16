import { z } from "zod";
import type { contacts } from "@/db/schema";
import { normalizePhone, phoneToCall } from "@/phone";
import { hasPassed } from "./call-times";
import {
  decideTickets,
  type TicketStep,
  type VagueIssue,
} from "./decide-tickets";
import { programsToOffer, type Situation } from "./situation";
import type { Understanding } from "./understand";

type Contact = typeof contacts.$inferSelect;

/** Questions the bot may ask only once in a chat. */
export type Asked = "call_offer" | "vague_issue" | "enrolled_with";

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
  /** The draft offers a call, which we may do only once. */
  offersCall: boolean;
  /** The programs they ask about that a call can be about. */
  callAbout: string[];
  /** What they asked about being called. Null if they said nothing about it. */
  contactWish: "dont_call" | "call_again" | null;
  tickets: TicketStep[];
  /** An issue the draft asks about, which we may do only once. */
  vagueIssue: VagueIssue | null;
  /** The number or email they say they enrolled with, for their tickets. */
  enrolledWith: string | null;
  /** They are joining a program, so a rewritten reply asks what is missing. */
  isJoining: boolean;
  /** The message to point to if this reply creates a lead. */
  completedBy: string;
};

const MAX_YEARS = 60;
const MAX_LENGTH = 100;

export const isEmail = (text: string) => z.email().safeParse(text).success;

const plain = (text: string) => text.toLowerCase().replace(/[\s-]/g, "");

export function decide(
  understood: Understanding,
  situation: Situation
): Decision {
  const { details, wantsProgram, asksWhichProgram } = understood;
  const { person, programs, now, unanswered } = situation;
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

  for (const key of Object.keys(profile) as (keyof typeof profile)[]) {
    if (profile[key] === person[key]) delete profile[key];
  }
  const { noLongerInterested, optsOut, offersCall } = understood;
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
    unanswered.findLast(({ text }) =>
      given.some((value) => text.toLowerCase().includes(value))
    ) ?? unanswered.at(-1)!;

  const wantedId = wanted?.id ?? earlier.programId;
  const programId = wantedId === person.enrolledProgramId ? null : wantedId;

  const contactWish = optsOut
    ? "dont_call"
    : wanted || callTime
      ? "call_again"
      : null;
  const mayBeCalled = person.optedOutAt
    ? contactWish === "call_again"
    : contactWish !== "dont_call";

  return {
    profile,
    rejected,
    programId,
    callTime,
    knownCallTime: callTime ?? stillAhead,
    offersCall:
      offersCall && mayBeCalled && !situation.asked.includes("call_offer"),
    callAbout: programsToOffer(situation)
      .map(({ name }) => name)
      .filter((name) => understood.programs.includes(name)),
    contactWish,
    ...tickets,
    isJoining:
      wanted !== undefined ||
      asksWhichProgram ||
      // Answering a question on the way there.
      (programId !== null &&
        (newEnrolledWith !== null || Object.keys(profile).length > 0)),
    completedBy: completedBy.id,
  };
}
