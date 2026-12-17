import type { NextRequest } from "next/server";
import { replyTo } from "@/bot";
import { parseId } from "@/conversation-id";
import { isSampleChat } from "@/db/conversations";
import { KEY_COOKIE, unsealKey } from "@/key-cookie";
import { openRouter } from "@/llm";
import { problem } from "../../../problems";

// The most seconds Vercel lets this request run.
export const maxDuration = 60;

/** Asks the bot to answer what is unanswered, using the person's own key. */
export async function POST(
  request: NextRequest,
  { params }: RouteContext<"/api/conversations/[id]/reply">
) {
  const conversationId = parseId((await params).id);
  if (!conversationId) return problem("chat_not_found");
  if (await isSampleChat(conversationId)) return problem("sample_chat");
  const apiKey = unsealKey(request.cookies.get(KEY_COOKIE)?.value);
  if (!apiKey) return problem("key_missing");
  const result = await replyTo(conversationId, openRouter(apiKey));
  if (result.status === "failed") return problem(result.reason);
  return Response.json(result);
}
