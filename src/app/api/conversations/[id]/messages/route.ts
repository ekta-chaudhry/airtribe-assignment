import { z } from "zod";
import { parseId } from "@/conversation-id";
import { saveMessage } from "@/db/conversations";
import { MESSAGE_LIMIT } from "@/limits";
import { problem } from "../../../problems";

const input = z.object({
  id: z.uuid(),
  text: z.string().trim().min(1).max(MESSAGE_LIMIT),
});

/** Saves a message. The reply is a separate request, so this one is quick. */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/conversations/[id]/messages">
) {
  const conversationId = parseId((await params).id);
  if (!conversationId) return problem("chat_not_found");
  const { data } = input.safeParse(await request.json().catch(() => null));
  if (!data) return problem("message_invalid");
  // Everyone can read the chats, so a key pasted here by mistake is refused.
  if (data.text.includes("sk-or-")) return problem("key_in_message");
  const saved = await saveMessage({ ...data, conversationId });
  if (saved === "not_found") return problem("chat_not_found");
  if (saved === "sample") return problem("sample_chat");
  return Response.json({ status: "saved" });
}
