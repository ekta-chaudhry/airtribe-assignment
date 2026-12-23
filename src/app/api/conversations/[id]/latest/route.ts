import { parseId } from "@/conversation-id";
import { latestInConversation } from "@/db/conversations";
import { problem } from "../../../problems";

/** Whether a chat changed, for a page that has it open. Small, as pages ask often. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/conversations/[id]/latest">
) {
  const id = parseId((await params).id);
  const latest = id && (await latestInConversation(id));
  return latest ? Response.json(latest) : problem("chat_not_found");
}
