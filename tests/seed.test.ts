import { and, eq, isNull } from "drizzle-orm";
import { expect, it } from "vitest";
import { getDb } from "@/db";
import { listConversations, readConversation } from "@/db/conversations";
import { nudgeFor } from "@/db/nudges";
import { contacts, programs } from "@/db/schema";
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
    (chat) => chat.lastMessage && !chat.isSample
  );
  expect(earlier.map((chat) => chat.phone).sort()).toEqual(
    visitors.map((chat) => chat!.phone).sort()
  );
});

it("gives every program its listed fee, also in a database seeded before", async () => {
  await seed();
  await getDb().update(programs).set({ summary: "An old summary." });
  await seed();

  const saved = await getDb().select().from(programs);
  const summaryOf = (name: string) =>
    saved.find((program) => program.name === name)?.summary;
  expect(saved).toHaveLength(3);
  // As shown on the public pages on 16 Dec 2026.
  expect(summaryOf("Product Management")).toContain("₹1,75,000");
  expect(summaryOf("Product Management")).toContain("₹1,44,999");
  expect(summaryOf("Backend Engineering")).toContain("₹1,75,000");
  expect(summaryOf("Backend Engineering")).toContain("₹1,49,999");
  expect(summaryOf("Data Analytics")).toContain("₹75,000");
  // Only its timing says which batch it is from.
  expect(summaryOf("Data Analytics")).toMatch(
    /^Length and timing, as in an earlier batch in 2024/
  );
});

it("lets the team nudge the sample visitors about the program they asked about", async () => {
  await seed();

  const visitors = await getDb().query.contacts.findMany({
    // The person in the sample chat has a lead already, and nobody can chat as them.
    where: and(
      isNull(contacts.enrolledProgramId),
      eq(contacts.isSample, false)
    ),
  });
  const nudges = await Promise.all(visitors.map(({ id }) => nudgeFor(id)));
  expect(nudges.map((nudge) => nudge?.ok && nudge.program).sort()).toEqual([
    "Backend Engineering",
    "Product Management",
  ]);
});

it("can leave out the sample chat, for recording a new one", async () => {
  await seed({ withSampleChat: false });

  const people = await getDb().query.contacts.findMany();
  expect(await getDb().select().from(programs)).toHaveLength(3);
  expect(people.map(({ phone }) => phone).sort()).toEqual(
    readyMadePeople.map(({ phone }) => phone).sort()
  );
  expect(people.some(({ isSample }) => isSample)).toBe(false);
});
