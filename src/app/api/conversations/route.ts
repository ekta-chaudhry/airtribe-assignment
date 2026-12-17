import { z } from "zod";
import { startConversation } from "@/db/conversations";
import { problem } from "../problems";

const input = z.object({ phone: z.string().max(50) });

/** Starts a chat for a phone number. */
export async function POST(request: Request) {
  const { data } = input.safeParse(await request.json().catch(() => null));
  const chat = data && (await startConversation(data.phone));
  if (!chat) return problem("phone_invalid");
  if (chat === "sample") return problem("sample_person");
  return Response.json({ conversationId: chat.conversationId });
}
