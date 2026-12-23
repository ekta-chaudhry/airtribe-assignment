import type { Missing } from "@/bot/create-lead";
import { readBack } from "@/bot/read-back";
import type { CreatedLead, Done } from "@/bot/save";
import type { Category, Understanding } from "@/bot/understand";

/** "a", "a and b", "a, b and c". */
export function list(items: string[], last = "and") {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`;
}

const DETAIL_NAMES: Record<string, string> = {
  name: "name",
  email: "email",
  phone: "phone number",
  preferredPhone: "number to call",
  program: "program",
  yearsOfExperience: "experience",
  currentRole: "role",
};
const detailName = (detail: string) => DETAIL_NAMES[detail] ?? detail;

/** What the LLM made of their messages, in a sentence or two. */
export function understoodInWords(understood: Understanding | null): string {
  if (!understood) return "Nothing it could use.";
  const { needs = [], issues = [], details } = understood;
  const parts: string[] = [];
  for (const issue of issues) {
    parts.push(
      issue.category === "Other"
        ? "Has a problem"
        : `Has a ${issue.category.toLowerCase()} problem`
    );
  }
  if (issues.length === 0 && needs.includes("problem")) {
    parts.push("Has a problem");
  }
  const leaves = understood.optsOut || understood.noLongerInterested;
  if (needs.includes("interested_in_program") && !leaves) {
    parts.push(`Wants to join ${understood.wantsProgram ?? "a program"}`);
  }
  if (needs.includes("program_question")) {
    const programs = understood.programs ?? [];
    parts.push(
      `Asked about ${programs.length ? list(programs) : "the programs"}`
    );
  }
  if (understood.optsOut) parts.push("Doesn't want to be called");
  else if (understood.noLongerInterested) parts.push("No longer interested");
  else if (understood.declinesCall) parts.push("Said no to a call for now");
  const given = Object.entries(details ?? {})
    .filter(([, value]) => value !== null && value !== "")
    .map(([detail]) => detailName(detail));
  if (given.length) parts.push(`Gave their ${list(given)}`);
  if (understood.callTime) parts.push(`Picked ${understood.callTime}`);
  if (understood.enrolledWith) {
    parts.push(`Says they enrolled with ${understood.enrolledWith}`);
  }
  if (needs.includes("off_topic")) parts.push("Wrote about something else");
  if (needs.includes("unclear")) parts.push("Not clear what they meant");
  if (parts.length === 0) {
    parts.push(needs.includes("greeting") ? "Said hello" : "Small talk");
  }
  return `${parts.join(". ")}.`;
}

const ASKED: Record<string, string> = {
  call_offer: "Offered a call from the team",
  enrolled_with: "Asked which number or email they enrolled with",
  vague_issue: "Asked what exactly is wrong",
};

const NOTHING_TO_SAVE = "Answered, nothing to save";

/** What stays of a reply that was dropped because the team took the chat over. */
export function droppedInWords(done: Partial<Done> | null): string[] {
  // Nobody saw what it asked.
  const kept = done
    ? doneInWords({ ...done, asks: [], addsDetailsQuestion: false })
    : [];
  return [
    ...kept.filter((line) => line !== NOTHING_TO_SAVE),
    "Sent no reply: the team took over",
  ];
}

/**
 * What our code saved, created or asked, one line each. A decision saved
 * before a field existed simply lacks it, so every field may be missing.
 */
export function doneInWords(done: Partial<Done> | null): string[] {
  if (!done) return ["Nothing was saved"];
  const lines: string[] = [];
  const saved = done.saved ?? [];
  if (saved.length) lines.push(`Saved ${list(saved.map(detailName))}`);
  for (const { detail, value } of done.corrected ?? []) {
    lines.push(`Changed the ${detailName(detail)} to ${value}`);
  }
  for (const { detail, written } of done.rejected ?? []) {
    lines.push(
      detail === "callTime"
        ? `Didn't save the call time “${written}”: it isn't a time we call`
        : `Didn't save the ${detailName(detail)} “${written}”: it isn't valid`
    );
  }
  if (done.lead?.status === "created") {
    lines.push(`Created a lead for ${done.lead.program}`);
  }
  if (done.lead?.status === "already_there") {
    lines.push(`Found their lead for ${done.lead.program}`);
  }
  for (const { number, status } of done.tickets ?? []) {
    lines.push(
      status === "created"
        ? `Created ticket ${number}`
        : status === "reopened"
          ? `Reopened ticket ${number} and added to it`
          : `Added to ticket ${number}`
    );
  }
  if (done.callTime) lines.push(`Noted the call time: ${done.callTime}`);
  if (done.optedOut === "now") lines.push("Noted they don't want to be called");
  if (done.saidNoToNudge) lines.push("Noted they said no to the nudge");
  for (const asked of done.asks ?? []) {
    if (ASKED[asked]) lines.push(ASKED[asked]);
  }
  if (done.addsDetailsQuestion) lines.push("Asked for details for a call");
  return lines.length ? lines : [NOTHING_TO_SAVE];
}

/** What reading along saved, one line each. It sends nothing, so it never answered. */
export function recordedInWords(
  understood: Understanding | null,
  done: Partial<Done> | null
): string[] {
  const lines = doneInWords(done).filter((line) => line !== NOTHING_TO_SAVE);
  const isVague = (understood?.issues ?? []).some(
    ({ ticket, saysWhatIsBroken }) => ticket === "new" && !saysWhatIsBroken
  );
  if (isVague) lines.push("Made no ticket: what's wrong isn't clear yet");
  return lines.length ? lines : ["Nothing to save"];
}

export type ReadAlongStatus = {
  text: string;
  action: "add_key" | "try_again" | null;
  isProblem: boolean;
};

/** Whether the LLM reads along with the team, in words. Null when there is no need to. */
export function readAlongStatus({
  withTeam,
  isToRead,
  hasKey,
  isReading,
  problem,
}: {
  withTeam: boolean;
  /** They wrote something to the team that isn't read yet. */
  isToRead: boolean;
  hasKey: boolean;
  isReading: boolean;
  /** Why the last reading failed, if nothing was read since. */
  problem: string | null;
}): ReadAlongStatus | null {
  if (!withTeam && !isToRead) return null;
  if (!hasKey) {
    const unread = withTeam
      ? "Nothing they write is read or saved"
      : "Some of what they told the team isn't read or saved yet";
    return {
      text: `${unread}: that needs your OpenRouter key.`,
      action: "add_key",
      isProblem: true,
    };
  }
  if (isReading) return quiet("Reading their latest messages…");
  if (problem) {
    return {
      text: `Couldn't read their latest messages. ${problem}`,
      action: "try_again",
      isProblem: true,
    };
  }
  return quiet(
    isToRead
      ? "New messages. They are read once it's quiet for 5 seconds."
      : "The LLM reads along and saves what they tell you. It can misread, so check it here."
  );
}
const quiet = (text: string) => ({ text, action: null, isProblem: false });

/**
 * Takes the read-back of a new lead out of the reply, so a card can show it.
 * Null when the reply doesn't hold every line, such as a fixed sentence.
 */
export function splitReadBack(text: string, lead: CreatedLead) {
  const lines = text.split("\n");
  const wanted = readBack(lead);
  const start = lines.indexOf(wanted[0]);
  if (start < 0) return null;
  const block = lines.slice(start, start + wanted.length);
  if (block.join("\n") !== wanted.join("\n")) return null;
  return {
    before: lines.slice(0, start).join("\n").trim(),
    after: lines
      .slice(start + wanted.length)
      .join("\n")
      .trim(),
  };
}

/** How a ticket is named to the person. The summary is for the team only. */
export const ticketTitle = (category: Category) =>
  category === "Other" ? "Support request" : `${category} problem`;

/** "No email or role", for someone whose lead isn't finished. */
export const missingInWords = (missing: Missing[]) =>
  `No ${list(missing.map(detailName), "or")}`;

type Timed = { costUsd: number | null; durationMs: number };

/** The cost, number and time of every LLM call, retries included. */
export function chatTotals(decisions: { calls: Timed[] }[]) {
  const calls = decisions.flatMap((decision) => decision.calls);
  return {
    // Rounded, so adding small fractions doesn't show 0.00074000000001.
    costUsd:
      Math.round(
        calls.reduce((sum, call) => sum + (call.costUsd ?? 0), 0) * 1e8
      ) / 1e8,
    calls: calls.length,
    durationMs: calls.reduce((sum, call) => sum + call.durationMs, 0),
  };
}

/** A cost in US cents, which reads better than a fraction of a dollar. */
export function costInWords(costUsd: number) {
  if (costUsd === 0) return "no cost";
  const cents = costUsd * 100;
  return `${Number(cents.toPrecision(2))} US cents`;
}

/** "6.5 s". */
export const secondsInWords = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/**
 * Leads under each picked call time, then those ready to call without one.
 * A time may be in their own words, so the groups keep the newest lead first
 * rather than sorting by date. The leads come newest first.
 */
export function groupLeads<Lead extends { callTime: string | null }>(
  leads: Lead[]
) {
  const groups: { callTime: string | null; leads: Lead[] }[] = [];
  for (const lead of leads.filter(({ callTime }) => callTime)) {
    const group = groups.find(({ callTime }) => callTime === lead.callTime);
    if (group) group.leads.push(lead);
    else groups.push({ callTime: lead.callTime, leads: [lead] });
  }
  const noTime = leads.filter(({ callTime }) => !callTime);
  if (noTime.length) groups.push({ callTime: null, leads: noTime });
  return groups;
}

/** Tickets by kind. They come newest first, so the first group has the newest. */
export function groupTickets<Ticket extends { category: string }>(
  tickets: Ticket[]
) {
  const groups: { category: Ticket["category"]; tickets: Ticket[] }[] = [];
  for (const ticket of tickets) {
    const group = groups.find(({ category }) => category === ticket.category);
    if (group) group.tickets.push(ticket);
    else groups.push({ category: ticket.category, tickets: [ticket] });
  }
  return groups;
}
