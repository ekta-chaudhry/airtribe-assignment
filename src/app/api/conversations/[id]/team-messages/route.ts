import { parseId } from "@/conversation-id";
import { postTeamMessage } from "@/db/takeover";
import { messageIn } from "../../../message-input";
import { problem } from "../../../problems";

/** Sends a message from the team, as written. No key needed, and no LLM call. */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/conversations/[id]/team-messages">
) {
  const conversationId = parseId((await params).id);
  if (!conversationId) return problem("chat_not_found");
  const { message, refused } = await messageIn(request);
  if (refused) return refused;
  const sent = await postTeamMessage({ ...message, conversationId });
  if (sent === "not_found") return problem("chat_not_found");
  if (sent === "sample") return problem("sample_chat");
  if (sent === "with_bot") return problem("with_bot");
  return Response.json({ status: "saved" });
}
