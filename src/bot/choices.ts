import { nextCallTimes } from "./call-times";
import type { Done } from "./save";
import type { Situation } from "./situation";
import type { Understanding } from "./understand";

/** The answers a screen can offer when the reply asks a question. */
export function choicesFor(
  { lead, rejected }: Done,
  { asksWhichProgram, wantsProgram }: Understanding,
  { programs, now }: Situation
): string[] | null {
  const asksForTime =
    (lead?.status === "created" && !lead.callTime) ||
    rejected.some(({ detail }) => detail === "callTime");
  if (asksForTime) return nextCallTimes(now);
  if (asksWhichProgram && !wantsProgram) {
    return programs.map((program) => program.name);
  }
  return null;
}
