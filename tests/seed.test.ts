import { expect, it } from "vitest";
import { listConversations, readConversation } from "@/db/conversations";
import { seed } from "@/db/seed";
import { readyMadePeople } from "@/db/seed-data";
import { newChat } from "./helpers";

it("adds enrolled learners, and visitors with an unfinished chat, only once", async () => {
  await seed();
  await seed();

  const chats = await Promise.all(
    readyMadePeople.map(async ({ phone }) =>
      readConversation(await newChat(phone))
    )
  );
  const enrolled = chats.filter((chat) => chat?.enrolledProgram);
  const visitors = chats.filter((chat) => !chat?.enrolledProgram);
  expect(enrolled.length).toBeGreaterThanOrEqual(2);
  expect(enrolled.every((chat) => chat?.cohort)).toBe(true);
  expect(visitors.length).toBeGreaterThanOrEqual(2);

  const earlier = (await listConversations()).filter(
    (chat) => chat.lastMessage
  );
  expect(earlier.map((chat) => chat.phone).sort()).toEqual(
    visitors.map((chat) => chat!.phone).sort()
  );
});
