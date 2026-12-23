import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { getDb } from "@/db";
import { readConversation } from "@/db/conversations";
import { decisions, messages } from "@/db/schema";
import { newChat, seedProgram } from "./helpers";

/** The statements of migration 0013 that change rows saved before it. */
const changesToOldRows = readFileSync("drizzle/0013_read_along.sql", "utf8")
  .split("--> statement-breakpoint")
  .filter((statement) => /^\s*(--.*\s+)*UPDATE/.test(statement));

it("marks what the bot answered as read, not what the team answered, and gives nudges to the team", async () => {
  await seedProgram();
  const conversationId = await newChat();
  const decision = async (isNudge = false) => {
    const [{ id }] = await getDb()
      .insert(decisions)
      .values({ conversationId, outcome: "replied", isNudge })
      .returning();
    return id;
  };
  const write = (
    sender: "contact" | "bot" | "team",
    text: string,
    decisionId: number | null
  ) =>
    getDb()
      .insert(messages)
      .values({ id: randomUUID(), conversationId, sender, text, decisionId });

  const reply = await decision();
  await write("contact", "hello", reply);
  await write("bot", "Hi!", reply);
  await write("bot", "Still interested?", await decision(true));
  const byTeam = await decision();
  await write("contact", "yes, I'm asha@example.com", byTeam);
  await write("team", "Great, noted!", byTeam);
  await write("contact", "thanks", null);

  expect(changesToOldRows).toHaveLength(2);
  for (const statement of changesToOldRows) {
    await getDb().execute(sql.raw(statement));
  }

  const saved = await readConversation(conversationId);
  expect(
    saved?.messages.map(({ sender, text, readBy }) => [sender, text, readBy])
  ).toEqual([
    ["contact", "hello", reply],
    ["bot", "Hi!", null],
    ["team", "Still interested?", null],
    ["contact", "yes, I'm asha@example.com", null],
    ["team", "Great, noted!", null],
    ["contact", "thanks", null],
  ]);
});
