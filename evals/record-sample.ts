import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { asc, eq, inArray, sum } from "drizzle-orm";
import { Client } from "pg";
import { replyTo } from "../src/bot";
import { getDb } from "../src/db";
import { saveMessage, startConversation } from "../src/db/conversations";
import { migrateDatabase } from "../src/db/migrate";
import {
  contacts,
  conversations,
  decisions,
  leads,
  llmCalls,
  messages,
  programs,
} from "../src/db/schema";
import { seed } from "../src/db/seed";
import { SAMPLE_CHAT_FILE, samplePerson } from "../src/db/seed-data";
import type { SampleChat } from "../src/db/sample-chat";
import { openRouter } from "../src/llm";

/** This run may spend at most this much, in US dollars. */
const LIMIT_USD = 0.01;

/**
 * The local database the sample is recorded in. Every run drops it and starts
 * again, so its name is fixed here and nothing can point the drop elsewhere.
 */
const SAMPLE_DATABASE = "airtribe_sample";
const SERVER = "postgresql://localhost:5432";

/**
 * Records the sample chat everyone sees first, with the real LLM, through the
 * same entry function as the app, in a local database of its own that each run
 * makes afresh. It costs money, so run it only when the sample has to change:
 *
 *   npx tsx evals/record-sample.ts
 */
async function main() {
  const apiKey = parseEnv(
    readFileSync(".env.local", "utf8")
  ).OPENROUTER_API_KEY;
  if (!apiKey) return stop("Put OPENROUTER_API_KEY in .env.local first");
  await startAfresh();
  process.env.DATABASE_URL = `${SERVER}/${SAMPLE_DATABASE}`;
  await migrateDatabase();
  // The sample person can't chat, so the recording starts without them.
  await seed({ withSampleChat: false });

  const chat = await startConversation(samplePerson.phone);
  if (!chat || chat === "sample") return stop("Can't chat as that number");
  const { conversationId } = chat;
  const llm = openRouter(apiKey);

  for (const text of samplePerson.says) {
    const costUsd = await spentIn(conversationId);
    if (costUsd > LIMIT_USD) return stop(`Stopped at $${costUsd}`);
    console.log(`> ${text}`);
    await saveMessage({ id: randomUUID(), conversationId, text });
    const result = await replyTo(conversationId, llm, { waitMs: 0 });
    console.log(`  ${result.status}`);
    if (result.status !== "replied") return stop("No reply, so no sample");
  }

  writeFileSync(
    SAMPLE_CHAT_FILE,
    `${JSON.stringify(await exportChat(conversationId), null, 2)}\n`
  );
  console.log(`Saved, $${await spentIn(conversationId)} spent`);
  process.exit(0);
}

/** Everything the screens show about the chat, without database ids. */
async function exportChat(conversationId: number): Promise<SampleChat> {
  const db = getDb();
  const [conversation] = await db
    .select({
      contact: contacts,
      program: programs.name,
      callTime: conversations.callTime,
      asked: conversations.asked,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(programs, eq(programs.id, conversations.programId))
    .where(eq(conversations.id, conversationId));
  const decisionRows = await db
    .select()
    .from(decisions)
    .where(eq(decisions.conversationId, conversationId))
    .orderBy(asc(decisions.id));
  const decisionIds = decisionRows.map(({ id }) => id);
  const calls = await db
    .select()
    .from(llmCalls)
    .where(inArray(llmCalls.decisionId, decisionIds))
    .orderBy(asc(llmCalls.id));
  const messageRows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.position));
  const leadRows = await db
    .select({
      program: programs.name,
      messageId: leads.messageId,
      callTime: leads.callTime,
    })
    .from(leads)
    .innerJoin(programs, eq(programs.id, leads.programId))
    .where(eq(leads.contactId, conversation.contact.id));
  const decisionAt = (id: number | null) =>
    id === null ? null : decisionIds.indexOf(id);
  const messageAt = (id: string) => messageRows.findIndex((m) => m.id === id);
  const { contact } = conversation;

  return {
    person: {
      name: contact.name,
      email: contact.email,
      yearsOfExperience: contact.yearsOfExperience,
      currentRole: contact.currentRole,
    },
    program: conversation.program,
    callTime: conversation.callTime,
    asked: conversation.asked,
    decisions: decisionRows.map(
      ({ understood, done, outcome, error, createdAt, id }) => ({
        understood,
        done,
        outcome,
        error,
        createdAt: createdAt.toISOString(),
        calls: calls
          .filter((call) => call.decisionId === id)
          .map((call) => ({
            purpose: call.purpose,
            attempt: call.attempt,
            model: call.model,
            inputTokens: call.inputTokens,
            outputTokens: call.outputTokens,
            costUsd: call.costUsd,
            durationMs: call.durationMs,
            outcome: call.outcome,
            error: call.error,
            prompt: call.prompt,
            answer: call.answer,
            createdAt: call.createdAt.toISOString(),
          })),
      })
    ),
    messages: messageRows.map(
      ({ sender, text, choices, decisionId, createdAt }) => ({
        sender,
        text,
        choices,
        decision: decisionAt(decisionId),
        createdAt: createdAt.toISOString(),
      })
    ),
    leads: leadRows.map(({ program, messageId, callTime }) => ({
      program,
      message: messageAt(messageId),
      callTime,
    })),
  };
}

/** Drops the sample database, if it is there, and creates it empty. */
async function startAfresh() {
  const server = new Client({ connectionString: `${SERVER}/postgres` });
  await server.connect();
  await server.query(`drop database if exists ${SAMPLE_DATABASE} with (force)`);
  await server.query(`create database ${SAMPLE_DATABASE}`);
  await server.end();
}

async function spentIn(conversationId: number) {
  const [row] = await getDb()
    .select({ costUsd: sum(llmCalls.costUsd).mapWith(Number) })
    .from(llmCalls)
    .innerJoin(decisions, eq(decisions.id, llmCalls.decisionId))
    .where(eq(decisions.conversationId, conversationId));
  return row.costUsd ?? 0;
}

function stop(message: string) {
  console.error(message);
  process.exit(1);
}

void main();
