import { describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { conversations } from "@/db/schema";
import {
  readConversation,
  startAsCopyOf,
  startAsNewVisitor,
  startConversation,
} from "@/db/conversations";
import { seedProgram } from "./helpers";
import { normalizePhone } from "@/phone";

/** None of these numbers is the sample person's. */
async function start(phone: string) {
  const chat = await startConversation(phone);
  if (chat === "sample") throw new Error("Not a number for this test");
  return chat;
}

describe("starting a chat", () => {
  it("opens the same contact and chat however the number is written", async () => {
    const written = [
      "98765 43210",
      "+91 98765-43210",
      "09876543210",
      "919876543210",
      "0091 98765 43210",
    ];
    const chats = [];
    for (const phone of written) chats.push(await start(phone));

    expect(new Set(chats.map((chat) => chat?.contactId)).size).toBe(1);
    expect(new Set(chats.map((chat) => chat?.conversationId)).size).toBe(1);
  });

  it("starts one chat when the same new number is started twice at once", async () => {
    const chats = await Promise.all([
      start("98765 43210"),
      start("98765 43210"),
    ]);
    expect(chats[0]?.conversationId).toBe(chats[1]?.conversationId);
  });

  it("can't hold a second chat for a person", async () => {
    const chat = await start("98765 43210");
    await expect(
      getDb().insert(conversations).values({ contactId: chat!.contactId })
    ).rejects.toThrow();
  });

  it("keeps a foreign number as a different contact", async () => {
    const indian = await start("98765 43210");
    const american = await start("+1 212 555 0123");
    expect(american?.contactId).not.toBe(indian?.contactId);
  });

  it.each(["", "hello", "12345", "98765 4321", "11111 11111"])(
    "refuses %j",
    async (phone) => {
      expect(await startConversation(phone)).toBeNull();
    }
  );
});

describe("starting as a new visitor", () => {
  it("gets a made-up number nobody has used, so the bot knows nothing about them", async () => {
    const taken = await start("98000 12345");

    const first = await startAsNewVisitor();
    const second = await startAsNewVisitor();

    const contactIds = [taken!.contactId, first.contactId, second.contactId];
    expect(new Set(contactIds).size).toBe(3);
    const chat = await readConversation(first.conversationId);
    expect(chat?.name).toBeNull();
    expect(normalizePhone(chat!.phone)).toBe(chat!.phone);
  });
});

describe("starting as a copy of a ready-made person", () => {
  it("is someone new each time, with that person's profile but not their chat", async () => {
    await seedProgram("Data Analytics");
    const rohan = await start("+919000000001");

    const first = await startAsCopyOf("+919000000001");
    const second = await startAsCopyOf("+919000000001");

    const contactIds = [rohan!.contactId, first.contactId, second.contactId];
    expect(new Set(contactIds).size).toBe(3);
    const chat = await readConversation(first.conversationId);
    expect(chat).toMatchObject({
      name: "Rohan Mehta",
      email: "rohan.mehta@example.com",
      enrolledProgram: "Data Analytics",
      cohort: 12,
      messages: [],
    });
  });
});
