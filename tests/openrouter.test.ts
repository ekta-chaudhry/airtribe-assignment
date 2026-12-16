import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { checkKey, openRouter } from "@/llm";

const KEY = "sk-or-v1-secret";
const form = z.object({ mood: z.enum(["good", "bad"]) });
const ask = (timeoutMs?: number) =>
  openRouter(KEY).fillIn({
    timeoutMs,
    purpose: "understand",
    messages: [{ role: "user", content: "hello" }],
    form,
  });

/** Stands in for OpenRouter and remembers the request it received. */
function fakeOpenRouter(status: number, body: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    typeof body === "string"
      ? new Response(body, { status })
      : Response.json(body, { status })
  );
  vi.stubGlobal("fetch", fetch);
  return () => {
    const [url, init] = fetch.mock.calls[0];
    return { url, headers: new Headers(init?.headers), body: init?.body };
  };
}

const answer = (content: string | null, finish_reason = "stop") => ({
  model: "openai/gpt-6-luna-20260922",
  choices: [{ finish_reason, message: { content } }],
  usage: { prompt_tokens: 1200, completion_tokens: 90, cost: 0.000165 },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("calling OpenRouter", () => {
  it("returns the filled-in form with its tokens and cost", async () => {
    fakeOpenRouter(200, answer('{"mood":"good"}'));

    expect(await ask()).toMatchObject({
      ok: true,
      value: { mood: "good" },
      call: {
        purpose: "understand",
        attempt: 1,
        model: "openai/gpt-6-luna-20260922",
        inputTokens: 1200,
        outputTokens: 90,
        costUsd: 0.000165,
        outcome: "ok",
        error: null,
        answer: '{"mood":"good"}',
      },
    });
  });

  it("caps the answer, turns thinking off and asks for a strict form", async () => {
    const request = fakeOpenRouter(200, answer('{"mood":"good"}'));
    const { call } = await ask();

    const body = JSON.parse(request().body as string);
    expect(body).toMatchObject({
      model: "openai/gpt-6-luna",
      max_tokens: 600,
      reasoning: { effort: "none" },
      provider: { require_parameters: true },
      // The same for every chat, so a call finds what earlier ones cached.
      session_id: "understand",
      response_format: { type: "json_schema", json_schema: { strict: true } },
    });
    expect(call.prompt).toEqual(body);
  });

  it("marks where the part that every chat shares ends, so it costs less", async () => {
    const request = fakeOpenRouter(200, answer('{"mood":"good"}'));
    await openRouter(KEY).fillIn({
      purpose: "understand",
      shared: "The rules.",
      messages: [
        { role: "system", content: "The rules. It is 5 PM." },
        { role: "user", content: "hello" },
      ],
      form,
    });
    expect(JSON.parse(request().body as string).messages).toEqual([
      {
        role: "system",
        content: [
          {
            type: "text",
            text: "The rules.",
            prompt_cache_breakpoint: { mode: "explicit" },
          },
          { type: "text", text: " It is 5 PM." },
        ],
      },
      { role: "user", content: "hello" },
    ]);
  });

  it("sends the key in a header and never returns it", async () => {
    const request = fakeOpenRouter(400, {
      error: { code: 400, message: `Something about ${KEY}` },
    });
    const result = await ask();

    expect(request().headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(JSON.stringify(result)).not.toContain(KEY);

    fakeOpenRouter(200, answer(`Your key is ${KEY}`));
    expect(JSON.stringify(await ask())).not.toContain(KEY);
  });

  it.each([
    [401, {}, "key_invalid"],
    [402, {}, "out_of_credit"],
    [403, { limit_source: "openrouter_key_limit" }, "out_of_credit"],
    [403, {}, "unavailable"],
    [429, {}, "unavailable"],
    [502, {}, "unavailable"],
  ])("explains a %i error %j as %s", async (code, metadata, reason) => {
    const body = { error: { code, message: "No", metadata } };
    fakeOpenRouter(code, body);
    expect(await ask()).toMatchObject({
      ok: false,
      reason,
      call: { outcome: reason, error: `${code}: No`, costUsd: null },
    });

    // The same error can also arrive looking like a success.
    fakeOpenRouter(200, body);
    expect(await ask()).toMatchObject({ ok: false, reason });
  });

  it("knows when the LLM declines: it writes a sentence instead of the form", async () => {
    fakeOpenRouter(200, answer("I'm sorry, but I can't assist with that."));
    expect(await ask()).toMatchObject({
      ok: false,
      reason: "declined",
      call: { outcome: "declined", costUsd: 0.000165 },
    });
  });

  it.each([
    ["doesn't fit the form", answer('{"mood":"confused"}')],
    ["is broken", answer('{"mood":"go')],
    ["is empty", answer(null)],
    ["was cut off", answer('{"mood":"good"}', "length")],
  ])(
    "refuses an answer that %s, and still counts its cost",
    async (_, body) => {
      fakeOpenRouter(200, body);
      expect(await ask()).toMatchObject({
        ok: false,
        reason: "invalid_answer",
        call: {
          outcome: "invalid_answer",
          costUsd: 0.000165,
          outputTokens: 90,
        },
      });
    }
  );

  it("treats a page that isn't JSON as OpenRouter being down", async () => {
    fakeOpenRouter(502, "<html>Bad gateway</html>");
    expect(await ask()).toMatchObject({ ok: false, reason: "unavailable" });
  });

  it.each([
    ["after 10 seconds", undefined, 10_000],
    ["sooner when there is less time left", 6_000, 6_000],
  ])("gives up %s", async (_, timeoutMs, givesUpAfter) => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      (_: string, { signal }: RequestInit) =>
        new Promise((_, reject) =>
          signal!.addEventListener("abort", () => reject(signal!.reason))
        )
    );
    const result = ask(timeoutMs);
    const settled = vi.fn();
    void result.then(settled);

    await vi.advanceTimersByTimeAsync(givesUpAfter - 100);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(await result).toMatchObject({
      ok: false,
      reason: "timeout",
      call: { costUsd: null },
    });
  });

  it("says OpenRouter is unavailable when the network fails", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect(await ask()).toMatchObject({ ok: false, reason: "unavailable" });
  });
});

describe("checking a key", () => {
  it.each([
    [200, { data: { limit_remaining: 4.2 } }, "ok"],
    [200, { data: { limit_remaining: null } }, "ok"],
    [200, { data: { limit_remaining: 0 } }, "out_of_credit"],
    [200, { data: { is_management_key: true } }, "key_invalid"],
    [401, { error: { code: 401, message: "No" } }, "key_invalid"],
    [500, { error: { code: 500, message: "No" } }, "unavailable"],
  ])("turns a %i with %j into %s", async (status, body, expected) => {
    const request = fakeOpenRouter(status, body);
    expect(await checkKey(KEY)).toBe(expected);
    expect(request().url).toBe("https://openrouter.ai/api/v1/key");
  });
});
