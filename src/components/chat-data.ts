import type { readConversation } from "@/db/conversations";

type Chat = NonNullable<Awaited<ReturnType<typeof readConversation>>>;

/**
 * What the chat screen needs. The exact prompt and answer of each call are
 * large, so they are left out and loaded only when someone opens them.
 */
export function forTheScreen(chat: Chat) {
  return {
    ...chat,
    decisions: chat.decisions.map((decision) => ({
      ...decision,
      calls: decision.calls.map((call) => ({
        id: call.id,
        purpose: call.purpose,
        attempt: call.attempt,
        model: call.model,
        inputTokens: call.inputTokens,
        outputTokens: call.outputTokens,
        costUsd: call.costUsd,
        durationMs: call.durationMs,
        outcome: call.outcome,
        error: call.error,
      })),
    })),
  };
}

export type ScreenChat = ReturnType<typeof forTheScreen>;

export type ScreenMessage = ScreenChat["messages"][number];
export type ScreenDecision = ScreenChat["decisions"][number];

/** The decisions behind nudges the team wrote. They made no LLM call. */
export const nudgeDecisionIds = ({ decisions }: ScreenChat) =>
  new Set(decisions.filter(({ isNudge }) => isNudge).map(({ id }) => id));
