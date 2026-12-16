import { parseId } from "@/conversation-id";
import { readConversation } from "@/db/conversations";
import { problem } from "../../problems";

/** Reads a chat with its decision log. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/conversations/[id]">
) {
  const id = parseId((await params).id);
  const conversation = id && (await readConversation(id));
  return conversation ? Response.json(conversation) : problem("chat_not_found");
}
