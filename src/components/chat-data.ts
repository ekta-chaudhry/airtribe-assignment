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

/**
 * The decision behind a nudge the team wrote. It made no LLM call. A nudge
 * always starts its chat, so it is the first message.
 */
export const nudgeDecisionId = ({ nudgedAt, messages }: ScreenChat) =>
  nudgedAt ? (messages[0]?.decisionId ?? null) : null;
