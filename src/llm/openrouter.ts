import { z } from "zod";
import type { Llm, LlmCall, LlmFailure, LlmRequest } from ".";

const API = "https://openrouter.ai/api/v1";
/** The most time one call may take. */
export const TIMEOUT_MS = 10_000;
const MAX_OUTPUT_TOKENS = 600;

/** The one place that sets the model. */
const model = () => process.env.LLM_MODEL || "openai/gpt-6-luna";

const apiError = z.object({
  code: z.coerce.number(),
  message: z.string().default(""),
  metadata: z.looseObject({ limit_source: z.string().optional() }).nullish(),
});

const completion = z.object({
  model: z.string().optional(),
  error: apiError.optional(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish() }).optional(),
      })
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      cost: z.number().optional(),
    })
    .optional(),
});

const keyInfo = z.object({
  data: z.object({
    limit_remaining: z.number().nullish(),
    is_management_key: z.boolean().optional(),
  }),
});

export function openRouter(apiKey: string): Llm {
  // Nothing should repeat the key back to us, but if it does, we don't keep it.
  const withoutKey = (text: string) => text.replaceAll(apiKey, "[key]");

  return {
    async fillIn({ purpose, messages, shared, form, timeoutMs }) {
      const prompt = {
        model: model(),
        messages: markShared(messages, shared),
        max_tokens: MAX_OUTPUT_TOKENS,
        reasoning: { effort: "none" },
        provider: { require_parameters: true },
        // Sends every chat's calls to the same provider, where the beginning
        // they share is kept. By itself OpenRouter goes by the first message,
        // and ours changes with every reply.
        session_id: purpose,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: purpose,
            strict: true,
            schema: z.toJSONSchema(form, { target: "draft-7" }),
          },
        },
      };
      const startedAt = performance.now();
      const response = await request(apiKey, "/chat/completions", {
        method: "POST",
        body: JSON.stringify(prompt),
        timeoutMs,
      });
      const body = completion.safeParse(response.body).data;
      const choice = body?.choices?.[0];
      const answer = choice?.message?.content ?? null;

      const call = (
        outcome: LlmCall["outcome"],
        error: string | null
      ): LlmCall => ({
        purpose,
        attempt: 1,
        model: body?.model ?? prompt.model,
        inputTokens: body?.usage?.prompt_tokens ?? null,
        outputTokens: body?.usage?.completion_tokens ?? null,
        costUsd: body?.usage?.cost ?? null,
        durationMs: Math.round(performance.now() - startedAt),
        outcome,
        error: error && withoutKey(error).slice(0, 500),
        prompt,
        answer: answer && withoutKey(answer),
      });
      const fail = (reason: LlmFailure, error: string) => ({
        ok: false as const,
        reason,
        call: call(reason, error),
      });

      if (response.failure) {
        return fail(response.failure.reason, response.failure.error);
      }
      if (choice?.finish_reason === "length") {
        return fail("invalid_answer", "The answer was cut off");
      }
      const filledIn = parseJson(answer);
      // A form that is only broken starts with a bracket.
      if (filledIn === null && answer && /^\s*[^\s{]/.test(answer)) {
        return fail("declined", "It wrote a sentence instead of the form");
      }
      const value = form.safeParse(filledIn);
      if (!value.success) {
        return fail("invalid_answer", z.prettifyError(value.error));
      }
      return { ok: true, value: value.data, call: call("ok", null) };
    },
  };
}

/** Splits the first message where the part that every chat shares ends. */
function markShared(
  messages: LlmRequest<unknown>["messages"],
  shared: string | undefined
) {
  const [first, ...rest] = messages;
  if (!shared || !first.content.startsWith(shared)) return messages;
  return [
    {
      role: first.role,
      content: [
        {
          type: "text",
          text: shared,
          prompt_cache_breakpoint: { mode: "explicit" },
        },
        { type: "text", text: first.content.slice(shared.length) },
      ],
    },
    ...rest,
  ];
}

/** Asks OpenRouter whether a key works. This costs nothing. */
export async function checkKey(
  apiKey: string
): Promise<"ok" | "key_invalid" | "out_of_credit" | "unavailable"> {
  const { failure, body } = await request(apiKey, "/key");
  if (failure) {
    return failure.reason === "key_invalid" ? "key_invalid" : "unavailable";
  }
  const info = keyInfo.safeParse(body).data?.data;
  if (!info) return "unavailable";
  // A management key can't make LLM calls.
  if (info.is_management_key) return "key_invalid";
  if (info.limit_remaining != null && info.limit_remaining <= 0) {
    return "out_of_credit";
  }
  return "ok";
}

type Response = {
  body: unknown;
  failure: { reason: LlmFailure; error: string } | null;
};

async function request(
  apiKey: string,
  path: string,
  { timeoutMs = TIMEOUT_MS, ...init }: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  try {
    const response = await fetch(API + path, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: stop.signal,
    });
    const body = parseJson(await response.text());
    // An error can also arrive with HTTP 200, so the body decides.
    const error = z.object({ error: apiError }).safeParse(body).data?.error;
    if (error) {
      return {
        body,
        failure: {
          reason: explain(error.code, error.metadata?.limit_source),
          error: `${error.code}: ${error.message}`,
        },
      };
    }
    if (!response.ok || body === null) {
      return {
        body,
        failure: {
          reason: explain(response.status),
          error: `HTTP ${response.status} without a readable body`,
        },
      };
    }
    return { body, failure: null };
  } catch (error) {
    return {
      body: null,
      failure: stop.signal.aborted
        ? { reason: "timeout", error: `No answer in ${timeoutMs} ms` }
        : { reason: "unavailable", error: String(error) },
    };
  } finally {
    clearTimeout(timer);
  }
}

function explain(code: number, limitSource?: string): LlmFailure {
  if (code === 401) return "key_invalid";
  // A key that has used up its own limit gives a 403 that names the limit.
  if (code === 402 || (code === 403 && limitSource)) return "out_of_credit";
  if (code === 408) return "timeout";
  return "unavailable";
}

function parseJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return null;
  }
}
