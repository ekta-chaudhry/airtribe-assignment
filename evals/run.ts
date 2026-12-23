import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { count, eq, sql, sum } from "drizzle-orm";
import { replyTo } from "../src/bot";
import { record } from "../src/bot/record";
import { getDb } from "../src/db";
import {
  readConversation,
  saveMessage,
  startAsCopyOf,
  startAsNewVisitor,
} from "../src/db/conversations";
import { migrateDatabase } from "../src/db/migrate";
import { listLeads } from "../src/db/leads";
import { nudgeFor, sendNudge } from "../src/db/nudges";
import { handBack, postTeamMessage, takeOver } from "../src/db/takeover";
import { listTickets, setTicketClosed } from "../src/db/tickets";
import {
  contacts,
  conversations,
  decisions,
  llmCalls,
  messages,
  programs,
} from "../src/db/schema";
import { seed } from "../src/db/seed";
import { openRouter } from "../src/llm";
import { nothing } from "../tests/helpers";
import { evalConversations, type EvalConversation } from "./conversations";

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
    // Someone new each run, so the bot knows nothing from an earlier one.
    const chat = phone ? await startAsCopyOf(phone) : await startAsNewVisitor();
    const { conversationId } = chat;
    if (nudgedAbout) await nudge(chat, nudgedAbout);

    let decisionsBefore = 0;
    for (const turn of turns) {
      const { says = [], teamClosesTickets, takeover, readsAlong } = turn;
      const checks: typeof turn.checks = {
        ...turn.checks,
        ...(readsAlong && {
          "sends them nothing": (_, __, { chat }) =>
            chat.messages.findLast(({ sender }) => sender === "bot")
              ?.decisionId !== chat.decisions.at(-1)?.id,
        }),
      };
      if ((await spent()).costUsd >= limit) {
        await getDb().$client.end();
        return stop(`Stopped: the $${limit} limit is used up`);
      }
      if (teamClosesTickets) await closeTickets(conversationId);
      if (takeover) await holdTakeover(conversationId, takeover);
      if (takeover && !readsAlong) await giveBack(conversationId);
      for (const text of [says].flat()) {
        await saveMessage({ id: randomUUID(), conversationId, text });
      }
      const result = readsAlong
        ? await record(conversationId, llm)
        : await replyTo(conversationId, llm);
      const saved = await readConversation(conversationId);
      const decision = saved?.decisions.at(-1);
      const reply = readsAlong ? "" : (saved?.messages.at(-1)?.text ?? "");
      // Before a reply, what the team answered may have been read first.
      const made = saved?.decisions.slice(decisionsBefore) ?? [];
      decisionsBefore = saved?.decisions.length ?? 0;
      const leads = (await listLeads()).filter(
        ({ phone }) => phone === saved?.phone
      );
      const tickets = (await listTickets()).filter(
        (ticket) => ticket.conversationId === conversationId
      );

      if (says.length) {
        console.log(`Person: ${[says].flat().join("\n        ")}`);
      }
      const isDone =
        result.status === "replied" || result.status === "recorded";
      if (!isDone || !saved || !decision) {
        failed += Object.keys(checks).length;
        console.log(
          `FAIL  ${result.status}: ${decision?.calls.at(-1)?.error ?? "no call"}`
        );
        continue;
      }
      if (!readsAlong) console.log(`Bot:    ${reply}`);
      const choices = saved.messages.at(-1)?.choices ?? null;
      const person = (await getDb().query.contacts.findFirst({
        where: eq(contacts.phone, saved.phone),
      }))!;
      if (choices) console.log(`        [${choices.join("] [")}]`);
      for (const { isRecording, understood, done, calls } of made) {
        if (calls.length === 0) continue;
        console.log(isRecording ? "        read along:" : "        reply:");
        console.log(`        ${JSON.stringify(understood)}`);
        console.log(`        ${JSON.stringify(done)}`);
      }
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
      for (const call of made.flatMap(({ calls }) => calls)) {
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

/**
 * An earlier question about the program and its answer, written here to save an
 * LLM call, then the default nudge.
 */
async function nudge(
  { contactId, conversationId }: { contactId: number; conversationId: number },
  program: string
) {
  const found = await getDb().query.programs.findFirst({
    where: eq(programs.name, program),
  });
  await getDb()
    .update(conversations)
    .set({ lastProgramId: found!.id })
    .where(eq(conversations.id, conversationId));
  const [{ id: decisionId }] = await getDb()
    .insert(decisions)
    .values({ conversationId, outcome: "replied" })
    .returning({ id: decisions.id });
  const both = { conversationId, decisionId };
  await getDb()
    .insert(messages)
    .values([
      {
        ...both,
        id: randomUUID(),
        sender: "contact",
        text: `is ${program} live?`,
        readBy: decisionId,
      },
      {
        ...both,
        id: randomUUID(),
        sender: "bot",
        text: "Hi! I'm the program assistant. Yes, it's live and online.",
      },
    ]);
  const allowed = await nudgeFor(contactId);
  if (!allowed?.ok) throw new Error(`Can't nudge: ${allowed?.reason}`);
  const sent = await sendNudge({ contactId }, allowed.text);
  if (!sent?.ok) throw new Error(`Can't nudge: ${sent?.reason}`);
  console.log(`Team:   ${allowed.text}`);
}

/** The team closes every open ticket of the chat, as the Close button does. */
async function closeTickets(conversationId: number) {
  for (const ticket of await listTickets()) {
    if (ticket.conversationId !== conversationId || ticket.closedAt) continue;
    await setTicketClosed(ticket.id, true);
    console.log(`Team:   closed ${ticket.number}`);
  }
}

/** The team takes the chat over, unless it has it already, and both sides write. */
async function holdTakeover(
  conversationId: number,
  lines: NonNullable<EvalConversation["turns"][number]["takeover"]>
) {
  if (!(await readConversation(conversationId))?.withTeam) {
    await done(takeOver(conversationId));
    console.log("Team:   takes the chat over");
  }
  for (const [sender, text] of lines) {
    const message = { id: randomUUID(), conversationId, text };
    if (sender === "team") await done(postTeamMessage(message));
    else await saveMessage(message);
    console.log(`${sender === "team" ? "Team:  " : "Person:"} ${text}`);
  }
}

async function giveBack(conversationId: number) {
  await done(handBack(conversationId));
  console.log("Team:   hands the chat back");
}

async function done(what: Promise<string>) {
  const result = await what;
  if (result !== "ok") throw new Error(`Takeover failed: ${result}`);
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
