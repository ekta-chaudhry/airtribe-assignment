import { MESSAGE_LIMIT, NUDGE_LIMIT } from "@/limits";

/**
 * Every problem our endpoints answer with, in words for the page. The chat
 * screen also shows the reply-failure ones under the bot's sorry message, next
 * to "Ask again", so they don't tell people to ask again themselves.
 */
export const PROBLEMS = {
  key_missing: [
    401,
    "The bot needs your OpenRouter key to reply. Add it in the key box.",
  ],
  key_invalid: [
    401,
    "OpenRouter didn't accept this key. Check it, then add it again.",
  ],
  key_not_checked: [
    502,
    "We couldn't reach OpenRouter to check the key. Try again in a minute.",
  ],
  out_of_credit: [
    402,
    "This key has no credit left. Add credit on OpenRouter, raise the key's limit, or use another key.",
  ],
  timeout: [504, "The bot took too long to answer. Your message is saved."],
  unavailable: [
    502,
    "The AI service isn't working right now and may be back in a minute. Your message is saved.",
  ],
  invalid_answer: [
    502,
    "The bot's answer didn't make sense, so we didn't send it. Your message is saved.",
  ],
  phone_invalid: [
    400,
    "That isn't a valid phone number. If it's from outside India, start with the country code, such as +1.",
  ],
  message_invalid: [
    400,
    `Write a message of up to ${MESSAGE_LIMIT.toLocaleString("en")} characters.`,
  ],
  key_in_message: [
    400,
    "This looks like an OpenRouter key, so we didn't send it: everyone can read the chats. Keys go in the key box only.",
  ],
  chat_not_found: [404, "This chat doesn't exist."],
  call_not_found: [404, "This LLM call doesn't exist."],
  sample_chat: [
    403,
    "This sample chat has ended. Start your own chat to write.",
  ],
  sample_person: [
    403,
    "That's the number of the person in the sample chat. Use another number.",
  ],
  takeover_invalid: [400, "Say whether the team has the chat."],
  with_bot: [
    409,
    "The bot has this chat again, so this wasn't sent. Take over to send it.",
  ],
  // Saved on the reply that was dropped, never the answer to a request.
  taken_over: [
    409,
    "The team took over this chat, so the bot's reply wasn't sent.",
  ],
  nudge_invalid: [400, `Write a message of up to ${NUDGE_LIMIT} characters.`],
  contact_not_found: [404, "This person doesn't exist."],
  nudge_blocked: [409, "This person can't be nudged."],
  ticket_change_invalid: [400, "Say whether the ticket is closed."],
  ticket_not_found: [404, "This ticket doesn't exist."],
} as const satisfies Record<string, [status: number, message: string]>;

export type ProblemCode = keyof typeof PROBLEMS;

/** Why reading along failed, where the words above are about a reply. */
const READING_PROBLEMS: Partial<Record<ProblemCode, string>> = {
  timeout: "The AI service took too long to answer.",
  unavailable:
    "The AI service isn't working right now and may be back in a minute.",
  invalid_answer: "The LLM's answer didn't make sense, so nothing was saved.",
  taken_over: "The team took the chat over meanwhile.",
};

/** The words for a problem while reading along with the team. */
export const readingProblemMessage = (code: string | null) =>
  READING_PROBLEMS[code as ProblemCode] ?? problemMessage(code);

/** The words for a problem code, such as one saved on a failed reply. */
export function problemMessage(code: string | null) {
  return code && code in PROBLEMS
    ? PROBLEMS[code as ProblemCode][1]
    : "Something went wrong on our side.";
}
