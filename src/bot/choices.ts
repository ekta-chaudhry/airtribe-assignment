import { nextCallTimes } from "./call-times";
import { changesTheReply, type Done } from "./save";
import type { Situation } from "./situation";
import type { Understanding } from "./understand";

/** The answers a screen can offer when the reply asks a question. */
export function choicesFor(
  done: Done,
  { asksWhichProgram, wantsProgram }: Understanding,
  { programs, now }: Situation
): string[] | null {
  const { lead, rejected, optedOut, asksToJoin } = done;
  const asksForTime =
    (lead?.status === "created" && !lead.callTime && !optedOut) ||
    rejected.some(({ detail }) => detail === "callTime");
  if (asksForTime) return nextCallTimes(now);
  const asksForProgram = changesTheReply(done)
    ? asksToJoin?.program === null
    : asksWhichProgram && !wantsProgram;
  if (asksForProgram) {
    return programs.map((program) => program.name);
  }
  return null;
}
