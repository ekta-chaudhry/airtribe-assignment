import { eq, sql } from "drizzle-orm";
import { ticketMessages, tickets } from "@/db/schema";
import { ticketNumber } from "@/ticket-number";
import type { Decision } from "./decide";
import type { Situation } from "./situation";
import type { Transaction } from "./turn";

export type TicketResult = {
  number: string;
  /** Reopened: a new fact from them opened a ticket the team had closed. */
  status: "created" | "updated" | "reopened";
  summary: string;
};

/** Creates tickets and adds to them. It runs only while the turn is ours. */
export async function saveTickets(
  tx: Transaction,
  { conversationId, person, unanswered, tickets: known }: Situation,
  decision: Decision
): Promise<TicketResult[]> {
  const results: TicketResult[] = [];
  for (const { ticketId, category, summary, messageIds } of decision.tickets) {
    const told = { category, summary };
    let id = ticketId;
    const wasClosed =
      known.find((ticket) => ticket.id === id)?.closedAt != null;
    const reopens = wasClosed && messageIds.length > 0;
    if (id) {
      const reopened = { closedAt: null, reopenedAt: sql`now()` };
      await tx
        .update(tickets)
        .set(reopens ? { ...told, ...reopened } : told)
        .where(eq(tickets.id, id));
    } else {
      const [created] = await tx
        .insert(tickets)
        .values({
          ...told,
          conversationId,
          messageId: unanswered.at(-1)!.id,
          wasEnrolled: person.enrolledProgramId !== null,
        })
        .returning({ id: tickets.id });
      id = created.id;
    }
    if (messageIds.length > 0) {
      const ofTicket = (messageId: string) => ({ ticketId: id, messageId });
      await tx.insert(ticketMessages).values(messageIds.map(ofTicket));
    }
    // Created by a message without a reply: they haven't heard of it yet.
    const createdBy = known.find((ticket) => ticket.id === id)?.messageId;
    const isNews =
      !createdBy || unanswered.some((message) => message.id === createdBy);
    results.push({
      number: ticketNumber(id),
      status: isNews ? "created" : reopens ? "reopened" : "updated",
      summary,
    });
  }
  const { enrolledWith } = decision;
  if (enrolledWith && results.length > 0) {
    await tx
      .update(tickets)
      .set({ enrolledWith })
      .where(eq(tickets.conversationId, conversationId));
  }
  return results;
}
