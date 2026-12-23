import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  withinReplyLimits,
  type Llm,
  type LlmCall,
  type LlmFailure,
  type LlmRequest,
} from "@/llm";

const form = z.object({ mood: z.string() });
const request = (purpose: string) => ({ purpose, messages: [], form });

/** An LLM whose every call takes a while and ends in the chosen way. */
function slowLlm(...calls: { takesMs: number; fails?: LlmFailure }[]) {
  const timeouts: (number | undefined)[] = [];
  const llm: Llm = {
    async fillIn<T>({ purpose, form, timeoutMs }: LlmRequest<T>) {
      timeouts.push(timeoutMs);
      const next = calls.shift();
      if (!next) throw new Error("More LLM calls than expected");
      await new Promise((done) => setTimeout(done, next.takesMs));
      const call: LlmCall = {
        purpose,
        attempt: 1,
        model: "fake-model",
        inputTokens: 900,
        outputTokens: 60,
        costUsd: 0.0001,
        durationMs: next.takesMs,
        outcome: next.fails ?? "ok",
        error: next.fails ?? null,
        prompt: {},
        answer: null,
      };
      return next.fails
        ? { ok: false as const, reason: next.fails, call }
        : { ok: true as const, value: form.parse({ mood: "good" }), call };
    },
  };
  return { llm, timeouts };
}

/** The limits around an LLM, with the calls that were logged. */
function limited(llm: Llm) {
  const logged: LlmCall[] = [];
  return {
    logged,
    llm: withinReplyLimits(llm, {
      startedAt: performance.now(),
      mayGoOn: async () => true,
      log: async (call) => void logged.push(call),
    }),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the limits on one reply", () => {
  it.each(["timeout", "unavailable", "invalid_answer"] as const)(
    "tries once more after %s, and logs both calls",
    async (fails) => {
      const { llm, logged } = limited(
        slowLlm({ takesMs: 0, fails }, { takesMs: 0 }).llm
      );
      expect(await llm.fillIn(request("understand"))).toMatchObject({
        ok: true,
        value: { mood: "good" },
      });
      expect(logged).toMatchObject([
        { attempt: 1, outcome: fails },
        { attempt: 2, outcome: "ok" },
      ]);
    }
  );

  it.each(["key_invalid", "out_of_credit"] as const)(
    "doesn't try again after %s",
    async (fails) => {
      const { llm, logged } = limited(slowLlm({ takesMs: 0, fails }).llm);
      expect(await llm.fillIn(request("understand"))).toEqual({
        ok: false,
        reason: fails,
      });
      expect(logged).toHaveLength(1);
    }
  );

  it("shares one retry between both steps, so a reply makes at most 3 calls", async () => {
    const { llm, logged } = limited(
      slowLlm(
        { takesMs: 0, fails: "unavailable" },
        { takesMs: 0 },
        { takesMs: 0, fails: "unavailable" }
      ).llm
    );
    expect(await llm.fillIn(request("understand"))).toMatchObject({ ok: true });
    expect(await llm.fillIn(request("write_reply"))).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(logged.map((call) => [call.purpose, call.attempt])).toEqual([
      ["understand", 1],
      ["understand", 2],
      ["write_reply", 1],
    ]);
    // Even a bug that asks for more can't spend more.
    expect(await llm.fillIn(request("write_reply"))).toMatchObject({
      ok: false,
    });
    expect(logged).toHaveLength(3);
  });

  it("gives a late call only the time that is left of 25 seconds", async () => {
    vi.useFakeTimers();
    const slow = slowLlm(
      { takesMs: 10_000, fails: "timeout" },
      { takesMs: 9_000 },
      { takesMs: 6_000, fails: "timeout" }
    );
    const { llm } = limited(slow.llm);

    const understood = llm.fillIn(request("understand"));
    await vi.advanceTimersByTimeAsync(19_000);
    expect(await understood).toMatchObject({ ok: true });
    const written = llm.fillIn(request("write_reply"));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await written).toEqual({ ok: false, reason: "timeout" });

    expect(slow.timeouts).toEqual([10_000, 10_000, 6_000]);
  });

  it("starts no call when there is too little time for an answer", async () => {
    vi.useFakeTimers();
    const { llm, logged } = limited(slowLlm().llm);
    await vi.advanceTimersByTimeAsync(24_000);
    expect(await llm.fillIn(request("understand"))).toEqual({
      ok: false,
      reason: "timeout",
    });
    expect(logged).toEqual([]);
  });
});
