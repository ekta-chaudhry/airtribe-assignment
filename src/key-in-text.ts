/**
 * Whether text holds an OpenRouter key. Everyone can read the chats, so a key
 * pasted into a message or a nudge by mistake is refused.
 */
export function containsKey(text: string) {
  return text.includes("sk-or-");
}
