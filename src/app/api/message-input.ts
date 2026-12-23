import { z } from "zod";
import { containsKey } from "@/key-in-text";
import { MESSAGE_LIMIT } from "@/limits";
import { problem } from "./problems";

const input = z.object({
  id: z.uuid(),
  text: z.string().trim().min(1).max(MESSAGE_LIMIT),
});

/** The message in a request, from the person or the team, or why it is refused. */
export async function messageIn(request: Request) {
  const { data } = input.safeParse(await request.json().catch(() => null));
  if (!data) return { message: null, refused: problem("message_invalid") };
  if (containsKey(data.text)) {
    return { message: null, refused: problem("key_in_message") };
  }
  return { message: data, refused: null };
}
