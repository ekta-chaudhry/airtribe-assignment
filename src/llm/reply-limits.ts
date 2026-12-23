import type { AskLlm, Llm, LlmCall, LlmFailure, LlmRequest } from ".";
import { TIMEOUT_MS } from "./openrouter";

const REPLY_LIMIT_MS = 25_000;
const MAX_CALLS = 3;
/** With less time than this left, a call would most likely be paid for nothing. */
const SHORTEST_CALL_MS = 2_000;

/**
 * Keeps one reply within its limits, however many steps it has: 3 calls, one
 * of them a retry, and 25 seconds. Every call is logged as soon as it ends. No
 * further call starts once the reply can't be sent any more.
 */
export function withinReplyLimits(
  llm: Llm,
  reply: {
    startedAt: number;
    mayGoOn: () => Promise<boolean>;
    log: (call: LlmCall) => Promise<void>;
  }
): AskLlm {
  let calls = 0;
  let retryLeft = true;

  return {
    async fillIn<T>(request: LlmRequest<T>) {
      let failure: LlmFailure = "timeout";
      for (let attempt = 1; ; attempt++) {
        const timeLeft = reply.startedAt + REPLY_LIMIT_MS - performance.now();
        if (calls >= MAX_CALLS || timeLeft < SHORTEST_CALL_MS) break;
        if (calls > 0 && !(await reply.mayGoOn())) break;
        calls++;
        const result = await llm.fillIn({
          ...request,
          timeoutMs: Math.min(TIMEOUT_MS, Math.floor(timeLeft)),
        });
        await reply.log({ ...result.call, attempt });
        if (result.ok) return { ok: true, value: result.value };

        failure = result.reason;
        if (isAboutTheKey(failure) || !retryLeft) break;
        retryLeft = false;
      }
      return { ok: false, reason: failure };
    },
  };
}

/** Only the person can fix these, so trying again or saying sorry won't help. */
export function isAboutTheKey(reason: LlmFailure) {
  return reason === "key_invalid" || reason === "out_of_credit";
}
