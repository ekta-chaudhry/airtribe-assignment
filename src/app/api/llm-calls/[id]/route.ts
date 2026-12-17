import { parseId } from "@/conversation-id";
import { readCall } from "@/db/conversations";
import { problem } from "../../problems";

/** The exact prompt and answer of one LLM call, loaded only when opened. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/llm-calls/[id]">
) {
  const id = parseId((await params).id);
  const call = id && (await readCall(id));
  return call ? Response.json(call) : problem("call_not_found");
}
