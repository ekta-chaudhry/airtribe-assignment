import type { LlmRequest } from "@/llm";
import type { Situation } from "./situation";

/**
 * The chat as the LLM reads it. Buttons the screen offered under a reply are a
 * question too, so a click reads as an answer to it. They come as a note of
 * our own, so the LLM doesn't copy them into its replies. So does who wrote a
 * message of the team's, because it can hold facts and promises the bot can't.
 */
export function chatForTheLlm(
  history: Situation["history"]
): LlmRequest<unknown>["messages"] {
  return history.flatMap(({ sender, text, choices }) => {
    const message = {
      role: sender === "contact" ? ("user" as const) : ("assistant" as const),
      content: text,
    };
    if (sender === "team") {
      return [{ role: "system" as const, content: FROM_THE_TEAM }, message];
    }
    if (sender !== "bot" || !choices?.length) return [message];
    return [
      message,
      {
        role: "system" as const,
        // Quoted, because a button can hold a comma, such as "No, thanks".
        content: `Under that reply, the screen offered these buttons, which ask them to pick one: ${choices.map((choice) => `"${choice}"`).join(", ")}.`,
      },
    ];
  });
}

const FROM_THE_TEAM =
  "A person on our team wrote the next message to them, not you.";
