# OpenRouter facts for the chat bot design

Read on 16 Dec 2026. Sources: OpenRouter docs (`https://openrouter.ai/docs/...`), the public models API, and the pricing page. "Source says" is quoted or paraphrased from the link. "Our reading" is our inference. No API key was used.

## 1. Structured output

**Answer:** Request it with `response_format: {type: "json_schema", json_schema: {name, strict: true, schema}}`. Enforcement is per provider endpoint, not guaranteed. Add `provider.require_parameters: true` so OpenRouter only routes to endpoints that support it.

Source says ([structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs)):

- Some providers guarantee conformance, "others translate your schema ... or treat it as a strong hint". "Support is determined per endpoint, not just per model."
- List supporting models with the models page filter, or the `structured_outputs` parameter on a model page. The models API also lists `structured_outputs` in `supported_parameters`.
- Response Healing plugin (`plugins: [{id: "response-healing"}]`) repairs bad JSON. It applies only to non-streaming requests and cannot fix output cut off by the token limit ([healing](https://openrouter.ai/docs/guides/features/plugins/response-healing)). Its cost is not stated.

Our reading: still validate the JSON in our code and handle a failure. The same model has several endpoints, and some lack `structured_outputs` (see section 4).

## 2. Tool calling

**Answer:** Supported by many cheap models and by several free ones. A specific tool can be forced.

Source says:

- The model only suggests a call. Our code runs it and sends the result back, and `tools` must be in every request ([tool calling](https://openrouter.ai/docs/guides/features/tool-calling)).
- Force one tool: `tool_choice: {"type":"function","function":{"name":"x"}}`. `"auto"`, `"none"` and `"required"` also exist. `parallel_tool_calls` defaults to true ([parameters](https://openrouter.ai/docs/api-reference/parameters)).
- Filter: `openrouter.ai/models?supported_parameters=tools`. Several `:free` models list `tools` in the models API.
- Combining tools with structured output: not documented ([best practices](https://openrouter.ai/docs/guides/features/tool-calling-best-practices.md)).

Our reading: design B needs at least two calls, so it costs at least about twice design A in tokens and latency. Design A can also use one forced tool as its "structured output".

## 3. Free models

**Answer:** 20 requests per minute. 50 per day, or 1,000 per day once you have bought at least $10 of credits.

Source says ([limits](https://openrouter.ai/docs/api-reference/limits), [pricing](https://openrouter.ai/pricing)):

- Failed attempts count toward the cap. A negative balance blocks even free models (402).
- `openrouter/free` picks a random free model that fits the request. The model is not choosable, availability varies, and latency may be higher ([free router](https://openrouter.ai/docs/guides/routing/routers/free-router.md)).
- A `:free` model in a fallback list can fall back to a paid model, billed at the paid price ([fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks)).
- Data policy: "separate settings for paid and free models" for routing to providers that may train on data ([provider logging](https://openrouter.ai/docs/guides/privacy/provider-logging.md)). The default for free endpoints is not documented.
- Free models can expire: the models API shows `expiration_date`.

Our reading: 50 requests a day is a handful of chats, so free models can't carry a public demo.

## 4. Prices (models API, 16 Dec 2026, USD per million tokens)

| Slug                           | In   | Out  | Cache read | Thinking                                   |
| ------------------------------ | ---- | ---- | ---------- | ------------------------------------------ |
| `openai/gpt-6-luna`            | 0.10 | 0.50 | 0.01       | On by default, can be turned off           |
| `anthropic/claude-haiku-5.5`   | 0.10 | 0.50 | 0.01       | Can be turned off                          |
| `deepseek/deepseek-v4.1-flash` | 0.05 | 0.48 | 0.018      | On by default, can be turned off           |
| `google/gemini-3.1-flash-lite` | 0.25 | 1.50 | 0.025      | On by default (minimal), can be turned off |
| `z-ai/glm-5.3:free`            | 0    | 0    | none       | Always on, default effort max              |

Prices are the list price from the [models API](https://openrouter.ai/api/v1/models). All five list `tools` and `structured_outputs`, but not on every endpoint. On 16 Dec, every `gpt-6-luna` endpoint listed `structured_outputs`, while 3 of 5 `claude-haiku-5.5` endpoints did ([luna endpoints](https://openrouter.ai/api/v1/models/openai/gpt-6-luna/endpoints), [haiku endpoints](https://openrouter.ai/api/v1/models/anthropic/claude-haiku-5.5/endpoints)). Endpoint prices for one model differ too: `deepseek-v4.1-flash` input ran from 0.02 to 0.13 on the endpoints checked.

Left out: `openai/gpt-5-nano` is slightly cheaper on input, but thinking can't be turned off and it expires on 9 Feb 2027.

Source says:

- Reasoning tokens "are considered output tokens and charged accordingly". Turn it off with `reasoning: {effort: "none"}` or `enabled: false`. `exclude: true` only hides it, and billing continues. Models marked `mandatory` reject `none`. A model that spends its whole `max_tokens` on reasoning returns empty content with `finish_reason: "length"` and is still billed ([reasoning](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens.md)).
- Fees: 5.5% on credit purchases (Standard), none on requests. BYOK: free up to $25,000 a month of list-price usage, then 5% ([pricing](https://openrouter.ai/pricing)).
- Each model's `reasoning` object shows `mandatory` and `default_effort`. `default_enabled` is absent for several models, so their on or off default is not documented.

Our reading: use a model where thinking can be set to `none`. Hidden thinking would cost more than the visible answer, and a small `max_tokens` could return nothing.

## 5. Prompt caching

**Answer:** Caching is automatic for OpenAI, DeepSeek, Grok, Moonshot, Z.AI and Gemini 2.5 and later. Anthropic needs `cache_control` breakpoints. An 800 to 1,500 token prompt qualifies only partly.

Source says ([prompt caching](https://openrouter.ai/docs/guides/best-practices/prompt-caching)):

- Minimums: OpenAI 1,024 tokens. Gemini 1,024 (2.5 Flash). Anthropic "512 to 4,096 depending on model". DeepSeek not stated.
- Reads cost 0.1x to 0.25x of input (DeepSeek 0.1x, OpenAI 0.25x or 0.5x by model). Anthropic writes cost 1.25x (5 minute) or 2x (1 hour). OpenAI writes are free before GPT-5.6. DeepSeek writes cost the input price.
- Responses show `prompt_tokens_details.cached_tokens`.

Our reading: an 800 token prompt does not qualify for OpenAI, and 1,500 does. Savings are small at these prices, so do not design around caching.

## 6. Errors

**Answer:** Errors use `{"error": {"code", "message", "metadata"}}`. The HTTP status matches `code` for request errors, but a 200 can still carry an error.

Source says ([errors](https://openrouter.ai/docs/api-reference/errors)):

- 400 bad request. 401 bad or disabled key. 402 no credit. 403 forbidden, guardrail or moderation (details in `metadata`: `reasons`, `flagged_input`, `provider_name`, `model_slug`). 408 timeout. 429 rate limit. 502 model down or invalid response. 503 no provider fits the routing. `Retry-After` on 429, 503 and some 402.
- HTTP 200 errors: non-streaming has an `error` object and no `choices`. Streaming sends an SSE chunk with `error` and `finish_reason: "error"`. A 200 can also be empty. Prompt processing may still be billed.
- Fallback: the `models` array tries the next model on any error. The model that served the request is billed, and the `model` field names it ([fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks)). `provider.allow_fallbacks: false` stops backup providers. `provider.only` and `order` restrict them ([provider routing](https://openrouter.ai/docs/guides/routing/provider-selection)). Failover happens only before any tokens reach us.
- Cancelling: aborting a stream stops billing only for supported providers (OpenAI, Anthropic, DeepSeek, Fireworks, Together and others). It does not for Google, Groq, Mistral or Bedrock. For non-streaming requests "the model will continue processing and you will be billed for the complete response" ([streaming](https://openrouter.ai/docs/api_reference/streaming.md)).
- Timeouts: whether a timed-out request is charged is not documented. The pricing page says "Failed attempts that error are not charged for model tokens".

Our reading: check `error` on every 200, and do not retry an empty "length" reply. A `max_tokens` cap bounds worst-case cost.

## 7. Usage reporting

**Answer:** Every response includes `usage` with tokens and cost. Nothing needs enabling ([usage accounting](https://openrouter.ai/docs/guides/guides/usage-accounting)).

Source says:

- Chat Completions: `prompt_tokens`, `completion_tokens`, `total_tokens`, `cost`, `cost_details`, `prompt_tokens_details.cached_tokens`, `completion_tokens_details.reasoning_tokens`. The old `usage.include` flag is deprecated and does nothing.
- `GET /api/v1/generation?id=gen-...` returns `total_cost`, native token counts, `model`, `provider_name`, `cancelled`, `finish_reason` and a `provider_responses` array of fallback attempts ([generation](https://openrouter.ai/docs/api-reference/get-a-generation)).
- Whether free models report `cost` is not documented.

## 8. The user's key

**Answer:** `GET /api/v1/key` validates a key without a model call. OAuth PKCE works, and the user can set a spending limit.

Source says:

- `GET /api/v1/key` returns `data` with `label`, `limit`, `limit_remaining`, `usage`, `is_free_tier`, and `free_model_daily_requests` ([key](https://openrouter.ai/docs/api-reference/api-keys/get-current-api-key)). It does not give account balance. `/api/v1/credits` needs a management key ([limits](https://openrouter.ai/docs/api-reference/limits)).
- PKCE ([OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth.md)):
  1. Send the user to `https://openrouter.ai/auth?callback_url=...&code_challenge=...&code_challenge_method=S256`.
  2. The user returns to the callback with `code`, valid 10 minutes.
  3. POST `https://openrouter.ai/api/v1/auth/keys` with `code`, `code_verifier` and `code_challenge_method`. The response's `key` field is the user's API key.
- Hosted apps must use an `https://` callback. Localhost on any port works. Optional `limit` prefills a dollar cap, but the user sees it as a prefill, so enforcement is the user's choice. `expiration` and `state` also exist.
- Storage: the OAuth page says to store the key "encrypted in a server-side database, or in the OS keychain", and never in "`localStorage`, `sessionStorage`, IndexedDB, or cookies readable by JavaScript" ([OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth.md)). Set a credit limit on every key ([authentication](https://openrouter.ai/docs/api-reference/authentication)).

Our reading: check a pasted key with `/api/v1/key` first and show `limit_remaining`. An encrypted cookie that JavaScript can't read (HttpOnly) follows the browser rule and keeps the key out of our database.

## Not documented / needs a live test

- Whether a timed-out or dropped request is billed, per provider.
- Default data policy on free endpoints.
- Whether free models return `usage.cost` (section 7).
- Tools plus structured output in one request, per model.
- Minimum cache size for Haiku 5.5, Gemini 3.1 Flash Lite and DeepSeek V4 Flash.
- Reasoning default for models that omit `default_enabled`.
- Browser (CORS) calls: only the 400 "CORS issues" mention exists, no guidance.
- Exact 401, 402 and 429 bodies for a real call (docs give only the shape).
- Whether the OAuth `limit` is enforced or only prefilled.
- Response Healing cost.
