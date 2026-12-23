"use client";

import { useRef, useState } from "react";
import { dayAndMonth } from "@/india-time";
import { formatPhone } from "@/phone";
import type { ScreenChat } from "./chat-data";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";
import type { ReadAlongStatus } from "./words";

const NOT_GIVEN = "Not given yet";

/** The lead this chat is about: one for the program they want, or made here. */
function leadOf(chat: ScreenChat) {
  const madeHere = new Set(chat.messages.map(({ id }) => id));
  return (
    chat.leads.find(({ program }) => program === chat.wantsProgram) ??
    chat.leads.findLast(({ messageId }) => madeHere.has(messageId)) ??
    null
  );
}

function details(chat: ScreenChat) {
  const lead = leadOf(chat);
  const years = chat.yearsOfExperience;
  return {
    lead,
    rows: [
      ["Name", chat.name],
      ["Phone", formatPhone(chat.preferredPhone ?? chat.phone)],
      ["Email", chat.email],
      ["Program", lead?.program ?? chat.wantsProgram],
      [
        "Experience",
        years === null ? null : `${years} ${years === 1 ? "year" : "years"}`,
      ],
      ["Current role", chat.currentRole],
    ] as [string, string | null][],
  };
}

/** Whether the panel is about a lead, or only about tickets. */
const showsLead = (chat: ScreenChat) =>
  chat.tickets.length === 0 ||
  chat.wantsProgram !== null ||
  leadOf(chat) !== null;

/** One line for the bar under the name on a phone. */
export function teamHeadline(chat: ScreenChat) {
  if (!showsLead(chat)) {
    return chat.tickets.length === 1
      ? `Ticket ${chat.tickets[0].number}`
      : `${chat.tickets.length} tickets`;
  }
  const { lead, rows } = details(chat);
  if (lead) return `Lead ready: ${chat.name}`;
  const given = rows.filter(([, value]) => value).length;
  return `${given} of 6 details`;
}

/** What the sales or support team gets from this chat. */
export function TeamPanel({
  chat,
  readAlong,
  onAddKey,
  onReadAgain,
}: {
  chat: ScreenChat;
  /** Whether the LLM reads along with the team. Null when there is no need to. */
  readAlong: ReadAlongStatus | null;
  onAddKey: () => void;
  onReadAgain: () => void;
}) {
  const line = useRef<HTMLParagraphElement>(null);
  const { lead, rows } = details(chat);
  // A detail that changes while the page is open is tinted for two seconds:
  // its row is keyed by its value, so it is drawn again and the fade replays.
  const [atOpen] = useState(() => new Map(rows));
  const changed = new Set(
    rows
      .filter(([label, value]) => value && atOpen.get(label) !== value)
      .map(([label]) => label)
  );
  const given = rows.filter(([, value]) => value).length;

  return (
    <section aria-labelledby="team-heading" className="px-5 py-5">
      <h2 id="team-heading" className="text-sm text-grey">
        What the team gets
      </h2>
      <div
        className={cn(
          "text-[15px]",
          readAlong && "mt-2 mb-4 rounded-card border border-line px-3 py-2",
          readAlong?.isProblem && "border-red"
        )}
      >
        {/* Always there, so a screen reader hears a problem, but not each reading. */}
        <p role="status" className="text-red">
          {readAlong?.isProblem ? readAlong.text : ""}
        </p>
        <p ref={line} tabIndex={-1} className="text-grey">
          {readAlong?.isProblem ? "" : readAlong?.text}
        </p>
        {readAlong?.action ? (
          <Button
            variant="outline"
            size="small"
            className="mt-2 mb-1"
            onClick={() => {
              if (readAlong.action === "add_key") return onAddKey();
              onReadAgain();
              // The button goes while it reads, so the keyboard needs a place.
              line.current?.focus();
            }}
          >
            {readAlong.action === "add_key" ? "Add key" : "Try again"}
          </Button>
        ) : null}
      </div>
      {showsLead(chat) ? (
        <>
          <p className="mt-2 text-[22px] leading-tight font-bold">
            {lead ? `Lead for ${lead.program}` : "No lead yet"}
          </p>
          <p
            className={cn(
              "mt-1 text-[15px] font-semibold",
              chat.optedOutAt && lead
                ? "text-red"
                : lead
                  ? "text-plum"
                  : "text-grey"
            )}
          >
            {chat.optedOutAt && lead
              ? "Asked not to be called"
              : lead
                ? lead.callTime
                  ? `Ready. Call ${lead.callTime}`
                  : "Ready to call, no time chosen"
                : `${given} of 6 details so far`}
          </p>
          <dl className="mt-3 border-t border-line">
            {rows.map(([label, value]) => (
              <div
                key={`${label}-${value}`}
                className={cn(
                  "grid grid-cols-[7rem_1fr] gap-3 border-b border-line px-1 py-2 text-[15px]",
                  changed.has(label) && "untint"
                )}
              >
                <dt className="text-grey">{label}</dt>
                <dd className={cn("break-words", !value && "text-grey")}>
                  {value ?? NOT_GIVEN}
                </dd>
              </div>
            ))}
          </dl>
          {chat.enrolledProgram ? (
            <p className="mt-2 text-sm text-grey">
              Enrolled in {chat.enrolledProgram}, Cohort {chat.cohort}
            </p>
          ) : null}
        </>
      ) : null}
      {chat.tickets.map((ticket) => (
        <article
          key={ticket.number}
          className="mt-4 rounded-card border border-line p-4"
        >
          <p className="flex items-baseline justify-between gap-2">
            <span className="text-[17px] font-bold">
              Ticket {ticket.number}
            </span>
            <span className="text-sm text-grey">
              {ticket.category}
              {ticket.closedAt
                ? ` · Closed ${dayAndMonth(ticket.closedAt)}`
                : ticket.reopenedAt
                  ? " · Reopened"
                  : ""}
            </span>
          </p>
          <p className="mt-1 text-[15px] font-semibold">{ticket.summary}</p>
          <p className="mt-2 text-sm text-grey">
            {ticket.wasEnrolled
              ? `${chat.enrolledProgram ?? "Enrolled"}${chat.cohort ? `, Cohort ${chat.cohort}` : ""}`
              : "Enrollment not found"}
          </p>
          {ticket.enrolledWith ? (
            <p className="text-sm text-grey">
              Says they used {ticket.enrolledWith}
            </p>
          ) : null}
          <h3 className="mt-3 text-sm text-grey">In their words</h3>
          <ul className="mt-1 space-y-1 text-[15px]">
            {ticket.words.map((words, at) => (
              <li key={at}>“{words}”</li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}
