import { z } from "zod";
import { startAsNewVisitor, startConversation } from "@/db/conversations";
import { problem } from "../problems";

const input = z.object({ phone: z.string().max(50).nullable() });

/** Starts a chat for a phone number, or as a new visitor without one. */
export async function POST(request: Request) {
  const { data } = input.safeParse(await request.json().catch(() => null));
  if (data?.phone === null) {
    const chat = await startAsNewVisitor();
    return Response.json({ conversationId: chat.conversationId });
  }
  const chat = data && (await startConversation(data.phone));
  if (!chat) return problem("phone_invalid");
  if (chat === "sample") return problem("sample_person");
  return Response.json({ conversationId: chat.conversationId });
}
