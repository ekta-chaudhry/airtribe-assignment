import { z } from "zod";
import { NUDGE_BLOCKED, sendNudge } from "@/db/nudges";
import { NUDGE_LIMIT } from "@/limits";
import { problem } from "../problems";

const input = z.object({
  contactId: z.number().int().positive(),
  text: z.string().trim().min(1).max(NUDGE_LIMIT),
});

/** Sends a nudge, written by the team, in a new chat. No LLM call. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { data } = input.safeParse(body);
  if (!data) return problem("nudge_invalid");
  const sent = await sendNudge(data.contactId, data.text);
  if (!sent) return problem("contact_not_found");
  if (!sent.ok) {
    const { reason } = sent;
    const message = NUDGE_BLOCKED[reason];
    return Response.json(
      { error: { code: "nudge_blocked", reason, message } },
      { status: 409 }
    );
  }
  return Response.json({ conversationId: sent.conversationId });
}
