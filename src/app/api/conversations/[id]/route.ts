import { z } from "zod";
import { parseId } from "@/conversation-id";
import { readConversation } from "@/db/conversations";
import { handBack, takeOver } from "@/db/takeover";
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

const input = z.object({ takenOver: z.boolean() });

/** Takes the chat over for the team, or hands it back to the bot. */
export async function PATCH(
  request: Request,
  { params }: RouteContext<"/api/conversations/[id]">
) {
  const { data } = input.safeParse(await request.json().catch(() => null));
  if (!data) return problem("takeover_invalid");
  const id = parseId((await params).id);
  if (!id) return problem("chat_not_found");
  const changed = await (data.takenOver ? takeOver(id) : handBack(id));
  if (changed === "not_found") return problem("chat_not_found");
  if (changed === "sample") return problem("sample_chat");
  return Response.json({ takenOver: data.takenOver });
}
