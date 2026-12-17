import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { count, eq, max, sql, sum } from "drizzle-orm";
import { replyTo } from "../src/bot";
import { getDb } from "../src/db";
import {
  readConversation,
  saveMessage,
  startConversation,
} from "../src/db/conversations";
import { migrateDatabase } from "../src/db/migrate";
import { listLeads } from "../src/db/leads";
import { nudgeFor, sendNudge } from "../src/db/nudges";
import { listTickets } from "../src/db/tickets";
import { contacts, conversations, llmCalls, programs } from "../src/db/schema";
import { seed } from "../src/db/seed";
import { readyMadePeople } from "../src/db/seed-data";
import { openRouter } from "../src/llm";
import { normalizePhone } from "../src/phone";
import { nothing } from "../tests/helpers";
import { evalConversations } from "./conversations";

/**
 * Runs scripted conversations with the real LLM, through the same entry
 * function as the app. This costs money, so it needs a spending limit:
 *
 *   npm run evals -- --limit 2 ["part of a conversation's name" ...]
 *
 * The limit is in US dollars and covers every eval run so far, because the
 * evals keep their calls in a database of their own.
 */
async function main() {
  const args = process.argv.slice(2);
  const limitAt = args.indexOf("--limit");
  const limit = limitAt < 0 ? NaN : Number(args[limitAt + 1]);
  if (!(limit > 0)) return stop("Add a spending limit, such as --limit 2");
  const wanted = args.toSpliced(limitAt, 2);

  // Read from the file only. A key in the shell may belong to another project.
  const apiKey = parseEnv(
    readFileSync(".env.local", "utf8")
  ).OPENROUTER_API_KEY;
  if (!apiKey) return stop("Put OPENROUTER_API_KEY in .env.local first");
  process.env.DATABASE_URL =
    process.env.EVAL_DATABASE_URL ??
    "postgresql://localhost:5432/airtribe_evals";

  const chosen = evalConversations.filter(
    ({ name }) =>
      wanted.length === 0 ||
      wanted.some((part) => name.toLowerCase().includes(part.toLowerCase()))
  );
  if (chosen.length === 0) return stop("No conversation matches");

  await migrateDatabase();
  await seed();
  const before = await spent();
  const llm = openRouter(apiKey);
  let passed = 0;
  let failed = 0;

  for (const { name, phone, nudgedAbout, turns } of chosen) {
    console.log(`\n## ${name}`);
    const costBefore = (await spent()).costUsd;
    const from = await newNumber();
    if (phone) await copyPerson(phone, from);
    let conversationId = nudgedAbout
      ? await nudge(from, nudgedAbout)
      : await newChat(from);

    for (const { says, inNewChat, checks } of turns) {
      if (inNewChat) conversationId = await newChat(from);
      if ((await spent()).costUsd >= limit) {
        await getDb().$client.end();
        return stop(`Stopped: the $${limit} limit is used up`);
      }
      for (const text of [says].flat()) {
        await saveMessage({ id: randomUUID(), conversationId, text });
      }
      const result = await replyTo(conversationId, llm);
      const saved = await readConversation(conversationId);
      const decision = saved?.decisions.at(-1);
      const reply = saved?.messages.at(-1)?.text ?? "";
      const leads = (await listLeads()).filter(
        ({ phone }) => phone === saved?.phone
      );
      const tickets = (await listTickets()).filter(
        (ticket) => ticket.conversationId === conversationId
      );

      console.log(`Person: ${[says].flat().join("\n        ")}`);
      if (result.status !== "replied" || !saved || !decision) {
        failed += Object.keys(checks).length;
        console.log(`FAIL  no reply: ${decision?.calls.at(-1)?.error}`);
        continue;
      }
      console.log(`Bot:    ${reply}`);
      const choices = saved.messages.at(-1)?.choices ?? null;
      const person = (await getDb().query.contacts.findFirst({
        where: eq(contacts.phone, saved.phone),
      }))!;
      if (choices) console.log(`        [${choices.join("] [")}]`);
      console.log(`        ${JSON.stringify(decision.understood)}`);
      console.log(`        ${JSON.stringify(decision.done)}`);
      for (const [check, passes] of Object.entries(checks)) {
        // Nothing was understood if the LLM declined to answer.
        const ok =
          (decision.understood || decision.error === "declined") &&
          passes(decision.understood ?? nothing, reply, {
            chat: saved,
            leads,
            tickets,
            choices,
            person,
          });
        if (ok) passed++;
        else failed++;
        console.log(`${ok ? "ok   " : "FAIL "} ${check}`);
      }
      for (const call of decision.calls) {
        console.log(
          `        ${call.purpose}, ${call.outcome}, ${call.model}, ${call.inputTokens} in, ${call.outputTokens} out, $${call.costUsd}, ${call.durationMs} ms`
        );
      }
    }
    const cost = (await spent()).costUsd - costBefore;
    console.log(`This conversation: $${cost.toFixed(6)}`);
  }

  const after = await spent();
  const cost = after.costUsd - before.costUsd;
  console.log(`\n${passed} checks passed, ${failed} failed`);
  console.log(
    `${after.calls - before.calls} calls, $${cost.toFixed(6)} in total, ` +
      `$${(cost / chosen.length).toFixed(6)} per conversation`
  );
  console.log(`All eval runs so far: $${after.costUsd.toFixed(6)}`);
  await getDb().$client.end();
  if (failed > 0) process.exitCode = 1;
}

async function newChat(phone: string) {
  const chat = await startConversation(phone);
  if (!chat || chat === "sample") throw new Error(`Can't chat as ${phone}`);
  return chat.conversationId;
}

/** An earlier chat about the program, then the default nudge in a new chat. */
async function nudge(phone: string, program: string) {
  const chat = await startConversation(phone);
  if (!chat || chat === "sample") throw new Error(`Can't chat as ${phone}`);
  const found = await getDb().query.programs.findFirst({
    where: eq(programs.name, program),
  });
  await getDb()
    .update(conversations)
    .set({ lastProgramId: found!.id })
    .where(eq(conversations.id, chat.conversationId));
  const allowed = await nudgeFor(chat.contactId);
  if (!allowed?.ok) throw new Error(`Can't nudge: ${allowed?.reason}`);
  const sent = await sendNudge({ contactId: chat.contactId }, allowed.text);
  if (!sent?.ok) throw new Error(`Can't nudge: ${sent?.reason}`);
  console.log(`Team:   ${allowed.text}`);
  return sent.conversationId;
}

/** The same person under another number, without their chats and tickets. */
async function copyPerson(phone: string, to: string) {
  const ready = readyMadePeople.find(
    (person) => person.phone === normalizePhone(phone)
  );
  if (!ready) throw new Error(`Not a ready-made person: ${phone}`);
  const { name, email, yearsOfExperience, currentRole, enrolled } = ready;
  const program = enrolled
    ? await getDb().query.programs.findFirst({
        where: eq(programs.name, enrolled.program),
      })
    : undefined;
  await getDb().insert(contacts).values({
    phone: to,
    name,
    email,
    yearsOfExperience,
    currentRole,
    enrolledProgramId: program?.id,
    cohort: enrolled?.cohort,
  });
}

/** Nobody has used it in an earlier run, so the bot knows nothing about them. */
async function newNumber() {
  const [{ latest }] = await getDb()
    .select({ latest: max(contacts.id) })
    .from(contacts);
  return `+9198${String(latest ?? 0).padStart(8, "0")}`;
}

/** A timeout may still be billed, so it counts as $0.001: more than a call costs. */
async function spent() {
  const [row] = await getDb()
    .select({
      calls: count(),
      timeouts: count(
        sql`case when ${llmCalls.outcome} = 'timeout' then 1 end`
      ),
      costUsd: sum(llmCalls.costUsd).mapWith(Number),
    })
    .from(llmCalls);
  return {
    calls: row.calls,
    costUsd: (row.costUsd ?? 0) + row.timeouts * 0.001,
  };
}

function stop(message: string) {
  console.error(message);
  process.exitCode = 1;
}

void main();
