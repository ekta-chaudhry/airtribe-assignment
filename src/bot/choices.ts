import { nextCallTimes } from "./call-times";
import { changesTheReply, type Done } from "./save";
import type { Situation } from "./situation";
import type { Understanding } from "./understand";

/** The answers a screen can offer when the reply asks a question. */
export function choicesFor(
  done: Done,
  { asksWhichProgram, wantsProgram, needs, programs: named }: Understanding,
  { programs, now, programId, lastProgramId }: Situation
): string[] | null {
  const { lead, rejected, optedOut, asksToJoin } = done;
  const asksForTime =
    (lead?.status === "created" && !lead.callTime && !optedOut) ||
    rejected.some(({ detail }) => detail === "callTime");
  if (asksForTime) return nextCallTimes(now);
  // Someone who wants to join with no program known is asked which one, even
  // when the LLM didn't mark the question.
  const noProgramKnown =
    !wantsProgram && named.length === 0 && !programId && !lastProgramId;
  const asksForProgram = changesTheReply(done)
    ? asksToJoin?.program === null
    : (asksWhichProgram && !wantsProgram) ||
      (noProgramKnown && needs.includes("interested_in_program"));
  if (asksForProgram) {
    return programs.map((program) => program.name);
  }
  return null;
}
