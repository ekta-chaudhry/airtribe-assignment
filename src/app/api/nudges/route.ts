import { z } from "zod";
import { NUDGE_BLOCKED, sendNudge } from "@/db/nudges";
import { containsKey } from "@/key-in-text";
import { NUDGE_LIMIT } from "@/limits";
import { problem } from "../problems";

const input = z.object({
  contactId: z.number().int().positive(),
  /** An Unfinished row's program. Without it, the one they mentioned last. */
  programId: z.number().int().positive().nullish(),
  text: z.string().trim().min(1).max(NUDGE_LIMIT),
});

/** Sends a nudge, written by the team, in the person's chat. No LLM call. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { data } = input.safeParse(body);
  if (!data) return problem("nudge_invalid");
  const { text, ...target } = data;
  if (containsKey(text)) return problem("key_in_message");
  const sent = await sendNudge(target, text);
  if (!sent) return problem("contact_not_found");
  if (!sent.ok) {
    const { reason } = sent;
    return problem("nudge_blocked", { reason, message: NUDGE_BLOCKED[reason] });
  }
  return Response.json({ conversationId: sent.conversationId });
}
