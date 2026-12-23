import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from ".";
import type { SampleChat } from "./sample-chat";
import recordedSample from "./sample-chat.json";
import {
  contacts,
  conversations,
  decisions,
  leads,
  llmCalls,
  messages,
  programs,
} from "./schema";
import { programSummaries, readyMadePeople, samplePerson } from "./seed-data";
import type { Transaction } from "@/bot/turn";

const sampleChat = recordedSample as SampleChat;

/**
 * Adds what is missing and refreshes the summaries. Safe to run again. Leave
 * out the sample chat only to record a new one: its person can't chat.
 */
export async function seed({ withSampleChat = true } = {}) {
  await getDb().transaction(async (tx) => {
    const saved = await tx
      .insert(programs)
      .values(programSummaries)
      .onConflictDoUpdate({
        target: programs.name,
        set: {
          summary: sql`excluded.summary`,
          source: sql`excluded.source`,
          checkedOn: sql`excluded.checked_on`,
        },
      })
      .returning({ id: programs.id, name: programs.name });
    const programId = (name: string) =>
      saved.find((program) => program.name === name)!.id;

    for (const { enrolled, earlierChat, ...person } of readyMadePeople) {
      const [contact] = await tx
        .insert(contacts)
        .values({
          phone: person.phone,
          name: person.name,
          email: person.email,
          yearsOfExperience: person.yearsOfExperience,
          currentRole: person.currentRole,
          enrolledProgramId: enrolled && programId(enrolled.program),
          cohort: enrolled?.cohort,
        })
        .onConflictDoNothing()
        .returning({ id: contacts.id });
      if (!contact || !earlierChat) continue;

      // The program they asked about last, so the team can nudge them.
      const named = earlierChat.at(-1)?.understood.programs ?? [];
      const [conversation] = await tx
        .insert(conversations)
        .values({
          contactId: contact.id,
          lastProgramId: named.length === 1 ? programId(named[0]) : null,
        })
        .returning({ id: conversations.id });
      for (const { text, understood, reply } of earlierChat) {
        const [decision] = await tx
          .insert(decisions)
          .values({
            conversationId: conversation.id,
            understood,
            outcome: "replied",
          })
          .returning({ id: decisions.id });
        const message = {
          conversationId: conversation.id,
          decisionId: decision.id,
        };
        await tx.insert(messages).values([
          {
            ...message,
            id: randomUUID(),
            sender: "contact",
            text,
            readBy: decision.id,
          },
          { ...message, id: randomUUID(), sender: "bot", text: reply },
        ]);
      }
    }
    if (withSampleChat) await addSampleChat(tx, programId);
  });
}

/** The recorded chat everyone sees first. Its person is only ever in it. */
async function addSampleChat(
  tx: Transaction,
  programId: (name: string) => number
) {
  const { person, decisions: recorded } = sampleChat;
  const [contact] = await tx
    .insert(contacts)
    .values({ phone: samplePerson.phone, ...person, isSample: true })
    .onConflictDoNothing()
    .returning({ id: contacts.id });
  if (!contact) return;

  const [conversation] = await tx
    .insert(conversations)
    .values({
      contactId: contact.id,
      programId: sampleChat.program ? programId(sampleChat.program) : null,
      callTime: sampleChat.callTime,
      asked: sampleChat.asked,
    })
    .returning({ id: conversations.id });
  const decisionIds: number[] = [];
  for (const { calls, createdAt, ...decision } of recorded) {
    const [saved] = await tx
      .insert(decisions)
      .values({
        ...decision,
        conversationId: conversation.id,
        createdAt: new Date(createdAt),
      })
      .returning({ id: decisions.id });
    decisionIds.push(saved.id);
    if (calls.length === 0) continue;
    await tx.insert(llmCalls).values(
      calls.map((call) => ({
        ...call,
        decisionId: saved.id,
        createdAt: new Date(call.createdAt),
      }))
    );
  }
  const messageIds = sampleChat.messages.map(() => randomUUID());
  await tx.insert(messages).values(
    sampleChat.messages.map(({ decision, createdAt, ...message }, at) => ({
      ...message,
      id: messageIds[at],
      conversationId: conversation.id,
      decisionId: decision === null ? null : decisionIds[decision],
      readBy:
        decision === null || message.sender !== "contact"
          ? null
          : decisionIds[decision],
      createdAt: new Date(createdAt),
    }))
  );
  for (const lead of sampleChat.leads) {
    await tx.insert(leads).values({
      contactId: contact.id,
      programId: programId(lead.program),
      messageId: messageIds[lead.message],
      callTime: lead.callTime,
    });
  }
}
