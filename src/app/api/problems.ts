import { MESSAGE_LIMIT } from "@/limits";

const problems = {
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
  timeout: [
    504,
    "The bot took too long to answer. Your message is saved. Ask for the reply again, or send the message again.",
  ],
  unavailable: [
    502,
    "The AI service isn't working right now. Your message is saved. In a minute, ask for the reply again, or send the message again.",
  ],
  invalid_answer: [
    502,
    "The bot's answer didn't make sense, so we didn't send it. Your message is saved. Ask for the reply again, or send the message again.",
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
  sample_chat: [
    403,
    "This sample chat has ended. Start your own chat to write.",
  ],
  sample_person: [
    403,
    "That's the number of the person in the sample chat. Use another number.",
  ],
} as const satisfies Record<string, [status: number, message: string]>;

/** The answer to a request that can't be carried out, in words for the page. */
export function problem(code: keyof typeof problems) {
  const [status, message] = problems[code];
  return Response.json({ error: { code, message } }, { status });
}
