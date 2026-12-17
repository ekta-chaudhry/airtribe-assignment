import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { POST as start } from "@/app/api/conversations/route";
import { POST as send } from "@/app/api/conversations/[id]/messages/route";
import { POST as reply } from "@/app/api/conversations/[id]/reply/route";
import { samplePerson } from "@/db/seed-data";
import { listConversations, readConversation } from "@/db/conversations";
import { listLeads } from "@/db/leads";
import { seed } from "@/db/seed";

it("adds the recorded sample chat once, with its lead and every LLM call", async () => {
  await seed();
  await seed();

  const samples = (await listConversations()).filter((chat) => chat.isSample);
  expect(samples).toHaveLength(1);
  const chat = await readConversation(samples[0].id);
  expect(chat?.name).toBe("Meera Iyer");
  expect(chat?.messages).toHaveLength(10);
  expect(chat?.decisions.flatMap((decision) => decision.calls)).toHaveLength(7);
  expect(chat?.decisions[0].calls[0].prompt).toHaveProperty("messages");

  const [lead] = await listLeads();
  expect(lead).toMatchObject({
    name: "Meera Iyer",
    program: "Data Analytics",
    callTime: "Thu 17 Dec, 1–6 PM",
    conversationId: samples[0].id,
  });
  expect(lead.message).toBe("i work as an accountant, 3 years now");
});

function request(body?: unknown) {
  return new NextRequest("http://localhost/api", {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const inChat = (id: number) => ({
  params: Promise.resolve({ id: String(id) }),
});

async function sampleChatId() {
  await seed();
  return (await listConversations()).find((chat) => chat.isSample)!.id;
}

it("takes no message in the sample chat, so everyone sees the same one", async () => {
  const id = await sampleChatId();

  const response = await send(
    request({ id: randomUUID(), text: "hello" }),
    inChat(id)
  );

  expect(response.status).toBe(403);
  expect((await response.json()).error.message).toBe(
    "This sample chat has ended. Start your own chat to write."
  );
  expect((await readConversation(id))?.messages).toHaveLength(10);
});

it("never replies in the sample chat", async () => {
  const id = await sampleChatId();

  const response = await reply(request(), inChat(id));

  expect(response.status).toBe(403);
});

it("doesn't start a chat as the person in the sample chat", async () => {
  await sampleChatId();
  const before = await listConversations();

  const response = await start(request({ phone: samplePerson.phone }));

  expect(response.status).toBe(403);
  expect(await listConversations()).toEqual(before);
});
