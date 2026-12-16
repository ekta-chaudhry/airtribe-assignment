import type { z } from "zod";

export type LlmFailure =
  | "key_invalid"
  | "out_of_credit"
  | "timeout"
  | "unavailable"
  | "invalid_answer";
export type LlmOutcome = "ok" | LlmFailure;

/** What we keep about every call, including failed ones. */
export type LlmCall = {
  purpose: string;
  attempt: number;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  durationMs: number;
  outcome: LlmOutcome;
  error: string | null;
  prompt: unknown;
  answer: string | null;
};

export type LlmRequest<T> = {
  purpose: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  /** The form the LLM must fill in. */
  form: z.ZodType<T>;
};

export type LlmResult<T> =
  | { ok: true; value: T; call: LlmCall }
  | { ok: false; reason: LlmFailure; call: LlmCall };

export interface Llm {
  /** Never throws: a failed call comes back with its reason. */
  fillIn<T>(request: LlmRequest<T>): Promise<LlmResult<T>>;
}

export { checkKey, openRouter } from "./openrouter";
