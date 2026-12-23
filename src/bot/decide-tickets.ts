import { ticketNumber } from "@/ticket-number";
import type { Situation } from "./situation";
import type { Category, Understanding } from "./understand";

/** What one ticket will say, and the messages to add to it. */
export type TicketStep = {
  /** Null makes a new ticket. */
  ticketId: number | null;
  category: Category;
  summary: string;
  messageIds: string[];
};

/** An issue too vague for a ticket, waiting for the answer to our one question. */
export type VagueIssue = Omit<TicketStep, "ticketId"> & {
  enrolledWith: string | null;
};

type TicketDecision = {
  tickets: TicketStep[];
  vagueIssue: VagueIssue | null;
  /** What they say they enrolled with, for every ticket of this chat. */
  enrolledWith: string | null;
  /** The same, if they said it just now and there is a ticket for it. */
  newEnrolledWith: string | null;
};

const MAX_SUMMARY = 200;
const MAX_ENROLLED_WITH = 100;

/** Puts each issue on a ticket of this chat or on a new one, or asks about it once. */
export function decideTickets(
  { issues, enrolledWith: given }: Understanding,
  situation: Situation
): TicketDecision {
  const { person, tickets, asked } = situation;
  const readsAlong = situation.mode === "read_along";
  // One the bot asked about is answered to the bot, not to the team.
  const waiting = readsAlong ? null : situation.vagueIssue;
  const messageIds = situation.newMessages.map(({ id }) => id);
  const unchanged = (
    { id, category, summary }: (typeof tickets)[number],
    messageIds: string[]
  ) => ({ ticketId: id, category, summary, messageIds });

  const known =
    tickets.find((ticket) => ticket.enrolledWith)?.enrolledWith ??
    waiting?.enrolledWith ??
    null;
  // Only the contact record decides who is enrolled ("Enrolled learner" in GLOSSARY.md).
  const claimed = person.enrolledProgramId
    ? null
    : given?.trim().slice(0, MAX_ENROLLED_WITH) || null;
  const enrolledWith = claimed ?? known;
  const isNew = claimed !== null && claimed !== known;

  // Unanswered but already on a ticket: everything was saved, and then the
  // reply was lost. Saving it again could only make a second ticket.
  const untold = tickets.filter((ticket) =>
    ticket.messageIds.some((id) => messageIds.includes(id))
  );
  if (untold.length > 0) {
    // Only a question about a vague one was never saved.
    const vague = issues.find(
      (issue) => issue.ticket === "new" && !issue.saysWhatIsBroken
    );
    const asksAboutIt = vague && !asked.includes("vague_issue");
    return {
      tickets: untold.map((ticket) => unchanged(ticket, [])),
      vagueIssue: asksAboutIt
        ? {
            category: vague.category,
            summary: vague.summary.trim().slice(0, MAX_SUMMARY),
            messageIds,
            enrolledWith,
          }
        : null,
      enrolledWith,
      newEnrolledWith: claimed,
    };
  }

  const steps: TicketStep[] = [];
  let vagueIssue: VagueIssue | null = null;
  let isTooVague = false;
  for (const {
    ticket: number,
    category,
    saysWhatIsBroken,
    ...issue
  } of issues) {
    const summary = issue.summary.trim().slice(0, MAX_SUMMARY);
    const named = tickets.find(({ id }) => ticketNumber(id) === number);
    // Not "new" and not a ticket of this chat: not sure, so the latest one.
    const ticket = named ?? (number === "new" ? null : tickets.at(-1));

    if (ticket) {
      const step =
        steps.find(({ ticketId }) => ticketId === ticket.id) ??
        unchanged(ticket, messageIds);
      if (named && saysWhatIsBroken) Object.assign(step, { category, summary });
      if (!steps.includes(step)) steps.push(step);
    } else if (!saysWhatIsBroken && readsAlong) {
      // Nobody asks about it here, so it waits until they say more.
      isTooVague = true;
    } else if (!saysWhatIsBroken && !asked.includes("vague_issue")) {
      vagueIssue ??= { category, summary, messageIds, enrolledWith };
    } else {
      steps.push({ ticketId: null, category, summary, messageIds });
    }
  }

  if (waiting) {
    // We asked once. Whatever they answered, the issue goes on a ticket now.
    // They may say it is about a ticket that was there before. One made from
    // the same message can't be it: that message told us of both.
    const isSameMessage = (id: number | null) =>
      tickets
        .find((ticket) => ticket.id === id)
        ?.messageIds.some((message) => waiting.messageIds.includes(message));
    let step =
      steps.find(({ ticketId }) => ticketId === null) ??
      steps.find(({ ticketId }) => !isSameMessage(ticketId));
    if (!step) {
      const { category, summary } = waiting;
      step = { ticketId: null, category, summary, messageIds };
      steps.push(step);
    }
    step.messageIds = [...waiting.messageIds, ...step.messageIds];
  }

  const latest = tickets.at(-1);
  if (steps.length === 0 && latest && isNew) {
    steps.push(unchanged(latest, messageIds));
  }
  const isForTicket = steps.length > 0 || vagueIssue !== null || isTooVague;
  return {
    tickets: steps,
    vagueIssue,
    enrolledWith,
    newEnrolledWith: isNew && isForTicket ? claimed : null,
  };
}
