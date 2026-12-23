import { parseId } from "@/conversation-id";
import { saveMessage } from "@/db/conversations";
import { messageIn } from "../../../message-input";
import { problem } from "../../../problems";

/** Saves a message. The reply is a separate request, so this one is quick. */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/conversations/[id]/messages">
) {
  const conversationId = parseId((await params).id);
  if (!conversationId) return problem("chat_not_found");
  const { message, refused } = await messageIn(request);
  if (refused) return refused;
  const saved = await saveMessage({ ...message, conversationId });
  if (saved === "not_found") return problem("chat_not_found");
  if (saved === "sample") return problem("sample_chat");
  return Response.json({ status: "saved" });
}
