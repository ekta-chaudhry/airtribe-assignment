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
  const { lead, rejected } = done;
  const asksForTime =
    (lead?.status === "created" && !lead.callTime) ||
    rejected.some(({ detail }) => detail === "callTime");
  if (asksForTime) return nextCallTimes(now);
  // Only the draft asks this. A reply that states a result is written again.
  if (asksWhichProgram && !wantsProgram && !changesTheReply(done)) {
    return programs.map((program) => program.name);
  }
  return null;
}
