import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from ".";
import {
  contacts,
  conversations,
  decisions,
  messages,
  programs,
} from "./schema";
import { programSummaries, readyMadePeople } from "./seed-data";

/** Adds what is missing and refreshes the summaries. Safe to run again. */
export async function seed() {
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

      const [conversation] = await tx
        .insert(conversations)
        .values({ contactId: contact.id })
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
          { ...message, id: randomUUID(), sender: "contact", text },
          { ...message, id: randomUUID(), sender: "bot", text: reply },
        ]);
      }
    }
  });
}
