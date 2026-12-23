import type { NextRequest } from "next/server";
import { record } from "@/bot/record";
import { parseId } from "@/conversation-id";
import { isSampleChat } from "@/db/conversations";
import { KEY_COOKIE, unsealKey } from "@/key-cookie";
import { openRouter } from "@/llm";
import { readingProblemMessage } from "@/problem-messages";
import { problem } from "../../../problems";

// The most seconds Vercel lets this request run.
export const maxDuration = 60;

/**
 * Reads what the person told the team and saves it, using the key of whoever
 * has the page open. It sends the person nothing.
 */
export async function POST(
  request: NextRequest,
  { params }: RouteContext<"/api/conversations/[id]/record">
) {
  const conversationId = parseId((await params).id);
  if (!conversationId) return problem("chat_not_found");
  const isSample = await isSampleChat(conversationId);
  if (isSample === null) return problem("chat_not_found");
  if (isSample) return problem("sample_chat");
  const apiKey = unsealKey(request.cookies.get(KEY_COOKIE)?.value);
  if (!apiKey) return problem("key_missing");
  const result = await record(conversationId, openRouter(apiKey));
  if (result.status === "failed") {
    const { reason } = result;
    return problem(reason, { message: readingProblemMessage(reason) });
  }
  return Response.json(result);
}
