import { z } from "zod";
import type { contacts } from "@/db/schema";
import { normalizePhone } from "@/phone";
import { hasPassed } from "./call-times";
import type { Situation } from "./situation";
import type { Understanding } from "./understand";

type Contact = typeof contacts.$inferSelect;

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
  callTime: string | null;
};

const MAX_YEARS = 60;
const MAX_LENGTH = 100;

export const isEmail = (text: string) => z.email().safeParse(text).success;

export function decide(
  { details, wantsProgram, ...understood }: Understanding,
  { person, programs, programId, now, ...before }: Situation
): Decision {
  const profile: Decision["profile"] = {};
  const rejected: Rejected[] = [];

  const name = details.name?.trim().slice(0, MAX_LENGTH);
  if (name) profile.name = name;

  const currentRole = details.currentRole?.trim().slice(0, MAX_LENGTH);
  if (currentRole) profile.currentRole = currentRole;

  const email = details.email?.trim();
  if (email) {
    if (isEmail(email)) profile.email = email;
    else rejected.push({ detail: "email", written: email });
  }

  const phone = details.phone?.trim();
  if (phone) {
    const number = normalizePhone(phone);
    if (!number) rejected.push({ detail: "phone", written: phone });
    else if (number !== (person.preferredPhone ?? person.phone)) {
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
  // The LLM may repeat the time they chose earlier. That is nothing new.
  if (callTime === before.callTime) callTime = null;
  if (callTime && hasPassed(callTime, now)) {
    rejected.push({ detail: "callTime", written: callTime });
    callTime = null;
  }

  for (const key of Object.keys(profile) as (keyof typeof profile)[]) {
    if (profile[key] === person[key]) delete profile[key];
  }
  const wanted = programs.find((program) => program.name === wantsProgram);
  return { profile, rejected, programId: wanted?.id ?? programId, callTime };
}
