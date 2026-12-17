import { z } from "zod";
import {
  startAsCopyOf,
  startAsNewVisitor,
  startConversation,
} from "@/db/conversations";
import { readyMadePeople } from "@/db/seed-data";
import { problem } from "../problems";

const input = z.union([
  z.object({ phone: z.string().max(50).nullable() }),
  // A case about a ready-made person starts as someone new with their profile.
  z.object({
    copyOf: z.enum(readyMadePeople.map(({ phone }) => phone)),
  }),
]);

/**
 * Opens the person's chat for a phone number, or a chat as someone new: a new
 * visitor without one, or a copy of a ready-made person for a case.
 */
export async function POST(request: Request) {
  const { data } = input.safeParse(await request.json().catch(() => null));
  if (data && "copyOf" in data) {
    const chat = await startAsCopyOf(data.copyOf);
    return Response.json({ conversationId: chat.conversationId });
  }
  if (data?.phone === null) {
    const chat = await startAsNewVisitor();
    return Response.json({ conversationId: chat.conversationId });
  }
  const chat = data && (await startConversation(data.phone));
  if (!chat) return problem("phone_invalid");
  if (chat === "sample") return problem("sample_person");
  return Response.json({ conversationId: chat.conversationId });
}
