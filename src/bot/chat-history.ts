import type { LlmRequest } from "@/llm";
import type { Situation } from "./situation";

/**
 * The chat as the LLM reads it. Buttons the screen offered under a message of
 * ours are a question too, so a click reads as an answer to it. They come as a
 * note of our own, so the LLM doesn't copy them into its replies. So does who
 * wrote a message of the team's, because it can hold facts and promises the bot
 * can't.
 */
export function chatForTheLlm(
  history: Situation["history"],
  {
    newFrom,
    forTheBot = true,
  }: {
    /** The first of their new messages. A line above it says they start. */
    newFrom?: string;
    /** Whoever only reads along needn't know which of us wrote a message. */
    forTheBot?: boolean;
  } = {}
): LlmRequest<unknown>["messages"] {
  const note = (content: string) => ({ role: "system" as const, content });
  return history.flatMap(({ id, sender, text, choices }, at) => {
    const lines: LlmRequest<unknown>["messages"] = [];
    // Without this line, the LLM fills in what older messages said once more.
    if (id === newFrom && at > 0) lines.push(note(NEW_MESSAGES));
    if (sender === "team" && forTheBot) lines.push(note(FROM_THE_TEAM));
    lines.push({
      role: sender === "contact" ? "user" : "assistant",
      content: text,
    });
    if (choices?.length) {
      // Quoted, because a button can hold a comma, such as "No, thanks".
      const buttons = choices.map((choice) => `"${choice}"`).join(", ");
      lines.push(
        note(
          `Under that reply, the screen offered these buttons, which ask them to pick one: ${buttons}.`
        )
      );
    }
    return lines;
  });
}

const NEW_MESSAGES =
  "Their new messages start here. Everything above was handled already, so fill in the form only for what comes below.";

const FROM_THE_TEAM =
  "A person on our team wrote the next message to them, not you.";
