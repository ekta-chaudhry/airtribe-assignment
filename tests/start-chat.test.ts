import { describe, expect, it } from "vitest";
import { startConversation } from "@/db/conversations";

describe("starting a chat", () => {
  it("opens the same contact however the number is written", async () => {
    const written = [
      "98765 43210",
      "+91 98765-43210",
      "09876543210",
      "919876543210",
      "0091 98765 43210",
    ];
    const chats = [];
    for (const phone of written) chats.push(await startConversation(phone));

    expect(new Set(chats.map((chat) => chat?.contactId)).size).toBe(1);
    expect(new Set(chats.map((chat) => chat?.conversationId)).size).toBe(5);
  });

  it("keeps a foreign number as a different contact", async () => {
    const indian = await startConversation("98765 43210");
    const american = await startConversation("+1 212 555 0123");
    expect(american?.contactId).not.toBe(indian?.contactId);
  });

  it.each(["", "hello", "12345", "98765 4321", "11111 11111"])(
    "refuses %j",
    async (phone) => {
      expect(await startConversation(phone)).toBeNull();
    }
  );
});
