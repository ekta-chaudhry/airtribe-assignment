import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as start } from "@/app/api/conversations/route";
import { GET as read } from "@/app/api/conversations/[id]/route";
import { POST as send } from "@/app/api/conversations/[id]/messages/route";
import { POST as reply } from "@/app/api/conversations/[id]/reply/route";
import { DELETE as removeKey, POST as addKey } from "@/app/api/key/route";
import { getDb } from "@/db";
import { nothing, seedProgram } from "./helpers";

const KEY = "sk-or-v1-a-very-secret-key";

function request(method: string, body?: unknown, cookie?: string) {
  return new NextRequest("http://localhost/api", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: cookie ? { cookie } : {},
  });
}
const inChat = (id: number | string) => ({
  params: Promise.resolve({ id: String(id) }),
});

/** Every request to OpenRouter gets this answer. */
const openRouterAnswers = (body: unknown, status = 200) =>
  vi.stubGlobal("fetch", async () => Response.json(body, { status }));

const answerWith = (reply: string) => ({
  model: "openai/gpt-6-luna",
  choices: [
    {
      finish_reason: "stop",
      message: {
        content: JSON.stringify({
          ...nothing,
          needs: ["greeting"],
          introduction: null,
          answers: null,
          next: reply,
          language: "English",
        }),
      },
    },
  ],
  usage: { prompt_tokens: 1000, completion_tokens: 50, cost: 0.000125 },
});
const filledInForm = answerWith("Hi there!");

async function startChat() {
  const response = await start(request("POST", { phone: "98765 43210" }));
  return (await response.json()).conversationId as number;
}
const sendMessage = (chat: number | string, text: string) =>
  send(request("POST", { id: randomUUID(), text }), inChat(chat));

/** Adds the key and returns the cookie the browser would send back. */
async function cookieWithKey() {
  openRouterAnswers({ data: { limit_remaining: 5 } });
  const response = await addKey(request("POST", { key: KEY }));
  return response.headers.get("set-cookie")!.split(";")[0];
}

beforeEach(async () => {
  await seedProgram();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the key", () => {
  it("is kept in an encrypted cookie that page scripts can't read", async () => {
    openRouterAnswers({ data: { limit_remaining: 5 } });
    const response = await addKey(request("POST", { key: `  ${KEY}\n` }));

    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=strict/i);
    expect(cookie).toMatch(/Max-Age=604800/i);
    expect(decodeURIComponent(cookie)).not.toContain(KEY);
    expect(await response.text()).not.toContain(KEY);
  });

  it.each([
    [{ error: { code: 401, message: "No" } }, 401, "key_invalid"],
    [{ data: { limit_remaining: 0 } }, 200, "out_of_credit"],
    [{ error: { code: 500, message: "No" } }, 500, "key_not_checked"],
  ])("is refused when OpenRouter says %j", async (body, status, code) => {
    openRouterAnswers(body, status);
    const response = await addKey(request("POST", { key: KEY }));
    expect(response.ok).toBe(false);
    expect((await response.json()).error.code).toBe(code);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("can be removed", async () => {
    const response = await removeKey();
    expect(response.headers.get("set-cookie")).toMatch(/Max-Age=0|1970/);
  });

  it("never reaches the database, the logs or a response", async () => {
    const logged = (["log", "info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {})
    );
    const cookie = await cookieWithKey();
    const chat = await startChat();
    const responses: string[] = [];

    for (const answer of [
      filledInForm,
      { error: { code: 400, message: `Bad request with ${KEY}` } },
    ]) {
      openRouterAnswers(answer);
      await sendMessage(chat, "hello");
      const response = await reply(
        request("POST", undefined, cookie),
        inChat(chat)
      );
      responses.push(await response.text());
    }
    responses.push(await (await read(request("GET"), inChat(chat))).text());

    const { rows } = await getDb().execute(sql`
      select (select json_agg(t) from llm_calls t) as calls,
             (select json_agg(t) from decisions t) as decisions,
             (select json_agg(t) from messages t) as messages`);
    expect(JSON.stringify(rows)).toContain("Hi there!");
    expect(JSON.stringify(rows)).not.toContain(KEY);
    expect(responses.join()).not.toContain(KEY);
    expect(JSON.stringify(logged.map((spy) => spy.mock.calls))).not.toContain(
      KEY
    );
  });
});

describe("starting a chat", () => {
  const started = async (body: unknown) => {
    const response = await start(request("POST", body));
    return { status: response.status, ...(await response.json()) };
  };

  it("opens the same chat again for the same number", async () => {
    const first = await started({ phone: "98765 43210" });
    const again = await started({ phone: "+91 98765 43210" });
    expect(again.conversationId).toBe(first.conversationId);
  });

  it("starts a case as someone new with a ready-made person's profile", async () => {
    const rohan = await started({ phone: "+919000000001" });
    const first = await started({ copyOf: "+919000000001" });
    const second = await started({ copyOf: "+919000000001" });

    const ids = [rohan, first, second].map((chat) => chat.conversationId);
    expect(new Set(ids).size).toBe(3);
    const saved = await (
      await read(request("GET"), inChat(first.conversationId))
    ).json();
    expect(saved.name).toBe("Rohan Mehta");
  });

  it("refuses to copy someone who isn't a ready-made person", async () => {
    const { status } = await started({ copyOf: "+919876543210" });
    expect(status).toBe(400);
  });
});

describe("chatting", () => {
  it("goes from a message to a reply", async () => {
    const cookie = await cookieWithKey();
    const chat = await startChat();
    expect((await sendMessage(chat, "hello")).status).toBe(200);
    openRouterAnswers(filledInForm);
    const response = await reply(
      request("POST", undefined, cookie),
      inChat(chat)
    );
    expect(await response.json()).toEqual({ status: "replied", more: false });

    const saved = await (await read(request("GET"), inChat(chat))).json();
    expect(saved.messages.map((m: { text: string }) => m.text)).toEqual([
      "hello",
      "Hi there!",
    ]);
    expect(saved.decisions[0].calls[0].costUsd).toBe(0.000125);
  });

  it("waits a moment, so a message sent just after asking is answered too", async () => {
    const cookie = await cookieWithKey();
    const chat = await startChat();
    await sendMessage(chat, "hi");
    openRouterAnswers(filledInForm);
    const asked = reply(request("POST", undefined, cookie), inChat(chat));
    await new Promise((done) => setTimeout(done, 1_000));
    await sendMessage(chat, "is it live?");

    expect(await (await asked).json()).toEqual({
      status: "replied",
      more: false,
    });
    const saved = await (await read(request("GET"), inChat(chat))).json();
    const [{ id }] = saved.decisions;
    expect(
      saved.messages.map((m: { decisionId: number }) => m.decisionId)
    ).toEqual([id, id, id]);
  });

  it("doesn't send a blank reply", async () => {
    const cookie = await cookieWithKey();
    const chat = await startChat();
    await sendMessage(chat, "hello");
    openRouterAnswers(answerWith(" \n"));
    const response = await reply(
      request("POST", undefined, cookie),
      inChat(chat)
    );
    expect((await response.json()).error.code).toBe("invalid_answer");
    const saved = await (await read(request("GET"), inChat(chat))).json();
    expect(saved.messages.at(-1).text).toContain("Sorry");
    // The blank draft goes to the second call, which is blank twice too.
    expect(
      saved.decisions[0].calls.map(
        ({ purpose }: { purpose: string }) => purpose
      )
    ).toEqual(["understand", "write_reply", "write_reply"]);
  });

  it("tells the second of two tabs that a reply is on its way", async () => {
    const cookie = await cookieWithKey();
    const chat = await startChat();
    await sendMessage(chat, "hello");
    openRouterAnswers(filledInForm);
    const ask = () => reply(request("POST", undefined, cookie), inChat(chat));
    const responses = await Promise.all([ask(), ask()]);
    const bodies = await Promise.all(responses.map((r) => r.json()));

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(bodies).toContainEqual({ status: "replied", more: false });
    expect(bodies).toContainEqual({ status: "busy" });
  });

  it("without a key, keeps the message, shows the chat and asks for a key", async () => {
    const chat = await startChat();
    expect((await sendMessage(chat, "hello")).status).toBe(200);

    for (const cookie of [undefined, "openrouter_key=tampered"]) {
      const response = await reply(
        request("POST", undefined, cookie),
        inChat(chat)
      );
      expect(response.status).toBe(401);
      expect((await response.json()).error.code).toBe("key_missing");
    }
    const saved = await (await read(request("GET"), inChat(chat))).json();
    expect(saved.messages).toHaveLength(1);
    expect(saved.decisions).toHaveLength(0);
  });

  it("says when the key runs out of credit", async () => {
    const cookie = await cookieWithKey();
    const chat = await startChat();
    await sendMessage(chat, "hello");
    openRouterAnswers({ error: { code: 402, message: "No credit" } }, 402);
    const response = await reply(
      request("POST", undefined, cookie),
      inChat(chat)
    );
    expect(response.status).toBe(402);
    expect((await response.json()).error).toMatchObject({
      code: "out_of_credit",
      message: expect.stringContaining("credit"),
    });
  });

  it("refuses a phone number that isn't real", async () => {
    for (const body of [{ phone: "123" }, { phone: 5 }, {}]) {
      const response = await start(request("POST", body));
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("phone_invalid");
    }
  });

  it("accepts 2,000 characters and refuses more, or none", async () => {
    const chat = await startChat();
    expect((await sendMessage(chat, "a".repeat(2000))).status).toBe(200);
    for (const text of ["a".repeat(2001), "   "]) {
      const response = await sendMessage(chat, text);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("message_invalid");
    }
  });

  it("doesn't save a message that contains an OpenRouter key", async () => {
    const chat = await startChat();
    const response = await sendMessage(chat, `my key is ${KEY} ok?`);
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("key_in_message");
    const saved = await (await read(request("GET"), inChat(chat))).json();
    expect(saved.messages).toHaveLength(0);
  });

  it("says when a chat doesn't exist", async () => {
    for (const id of [999, "abc", "1.5", "99999999999999999999"]) {
      expect((await sendMessage(id, "hello")).status).toBe(404);
      expect((await read(request("GET"), inChat(id))).status).toBe(404);
    }
  });
});
