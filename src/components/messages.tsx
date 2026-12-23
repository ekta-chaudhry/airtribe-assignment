"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { CreatedLead } from "@/bot/save";
import { OLD_SORRY, SORRY } from "@/bot/fixed-replies";
import type { Category } from "@/bot/understand";
import { chatDay, clockTime, startsADay } from "@/india-time";
import { problemMessage } from "@/problem-messages";
import {
  nudgeDecisionIds,
  type ScreenChat,
  type ScreenDecision,
  type ScreenMessage,
} from "./chat-data";
import { CATEGORY_ICONS, Icon } from "./icons";
import { MESSAGES_ID } from "./ids";
import { DEMO_WARNING } from "./notices";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";
import { ReasonButton } from "./ui/reason-button";
import { splitReadBack, ticketTitle } from "./words";
import { useIndiaDay } from "./use-india-day";
import type { Sender } from "./use-sending";

const STARTERS = ["Explore programs", "Report a problem"];

/**
 * The messages, as a log that announces new ones. Each bot message is text,
 * with a separate button over it that shows how that reply was made.
 */
export function Messages({
  chat,
  pending,
  replying,
  selected,
  onSelect,
  onSend,
  canWrite,
  asTeam,
  onAskAgain,
  openAt,
}: {
  chat: ScreenChat;
  pending: { id: string; text: string; sender: Sender }[];
  replying: boolean;
  selected: number | null;
  onSelect: (decisionId: number) => void;
  /** Sends one of the answers offered, as the person. */
  onSend: (text: string) => void;
  /** They can write as the person now. */
  canWrite: boolean;
  /** They write as the team now, so the person's answers aren't offered. */
  asTeam: boolean;
  /** Null while the bot can't be asked. */
  onAskAgain: (() => void) | null;
  openAt: string | null;
}) {
  const log = useRef<HTMLDivElement>(null);
  // Cards that were already there when the page opened don't slide in.
  const [firstIds] = useState(() => new Set(chat.messages.map(({ id }) => id)));
  const decisionOf = new Map(chat.decisions.map((d) => [d.id, d]));
  const messages: ScreenMessage[] = [
    ...chat.messages,
    ...pending
      .filter(({ id }) => !chat.messages.some((message) => message.id === id))
      .map(({ id, text, sender }) => ({
        id,
        text,
        sender,
        choices: null,
        decisionId: null,
        readBy: null,
        conversationId: chat.id,
        position: Number.MAX_SAFE_INTEGER,
        createdAt: new Date(),
      })),
  ];
  const count = messages.length;
  const now = useIndiaDay();

  // Opens at the message behind a lead or ticket, otherwise at the newest.
  useEffect(() => {
    const target = openAt && document.getElementById(`message-${openAt}`);
    if (target) target.scrollIntoView({ block: "center" });
  }, [openAt]);
  useEffect(() => {
    if (openAt && count === firstIds.size) return;
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [count, replying, openAt, firstIds]);

  // Reading along sends nothing, so it says nothing about a reply.
  const lastReply = chat.decisions.findLast(({ isRecording }) => !isRecording);
  const nudgeIds = nudgeDecisionIds(chat);
  const categories = new Map(
    chat.tickets.map(({ number, category }) => [number, category])
  );
  const replyNumber = new Map(
    messages
      .filter(({ sender }) => sender !== "contact")
      .map(({ id }, at) => [id, at + 1])
  );

  return (
    <>
      <div role="status" className="sr-only">
        {replying ? "The bot is typing" : ""}
      </div>
      <div
        ref={log}
        id={MESSAGES_ID}
        role="log"
        aria-label="Messages"
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-5 split:px-6"
      >
        {messages.length === 0 ? (
          <EmptyChat
            name={chat.name}
            canWrite={canWrite}
            asTeam={asTeam}
            onSend={onSend}
          />
        ) : null}
        <ol className="flex flex-col">
          {messages.map((message, at) => {
            const next = messages[at + 1];
            // A new day starts a new run, as the day comes between them.
            const endsRun =
              !next ||
              next.sender !== message.sender ||
              startsADay(message.createdAt, next.createdAt);
            const isLast = at === messages.length - 1;
            const day = startsADay(
              messages[at - 1]?.createdAt,
              message.createdAt
            ) ? (
              <li className="mb-4 flex justify-center">
                {/* Today on the server can be Yesterday by the time it loads. */}
                <span
                  suppressHydrationWarning
                  className="rounded-full bg-bubble px-3 py-1 text-[13px] font-semibold text-grey"
                >
                  {chatDay(message.createdAt, now)}
                </span>
              </li>
            ) : null;
            if (message.sender === "contact") {
              return (
                <Fragment key={message.id}>
                  {day}
                  <li
                    id={`message-${message.id}`}
                    className={cn(
                      "flex justify-end",
                      endsRun ? "mb-4" : "mb-1"
                    )}
                  >
                    <p
                      className={cn(
                        "relative max-w-[min(32rem,85%)] rounded-bubble bg-ink px-3.5 py-2 text-base whitespace-pre-wrap text-white",
                        endsRun && "tail-right rounded-br-none"
                      )}
                    >
                      <span className="sr-only">They wrote: </span>
                      {message.text}
                      <SentAt time={message.createdAt} tone="light" />
                    </p>
                  </li>
                </Fragment>
              );
            }
            const decision = message.decisionId
              ? decisionOf.get(message.decisionId)
              : undefined;
            const failed =
              [SORRY, OLD_SORRY].includes(message.text) ||
              decision?.outcome === "failed";
            // A failure after a sorry message adds no second one, so the newest
            // failed reply's reason goes under the last sorry message.
            const reason = failed
              ? isLast && lastReply?.outcome === "failed"
                ? lastReply.error
                : (decision?.error ?? null)
              : null;
            const number = replyNumber.get(message.id)!;
            const isSelected =
              !failed && decision !== undefined && selected === decision.id;
            const isNudge =
              message.decisionId !== null && nudgeIds.has(message.decisionId);
            const byTeam = message.sender === "team";
            const before = messages[at - 1];
            // Once above a run of them, as the run is one person writing.
            const label = isNudge
              ? "Nudge from the team"
              : byTeam && (day || before?.sender !== "team")
                ? "The team"
                : null;
            return (
              <Fragment key={message.id}>
                {day}
                <li
                  id={`message-${message.id}`}
                  className={cn(
                    "flex flex-col items-start",
                    endsRun ? "mb-4" : "mb-1"
                  )}
                >
                  {label ? (
                    <p aria-hidden="true" className="mb-1 text-sm text-grey">
                      {label}
                    </p>
                  ) : null}
                  <div
                    className={cn(
                      "relative max-w-[min(34rem,90%)] rounded-bubble px-3.5 py-2 text-base",
                      failed ? "border-2 border-red bg-white" : "bg-bubble",
                      isSelected && "ring-2 ring-ink ring-offset-0",
                      endsRun && "rounded-bl-none"
                    )}
                  >
                    {endsRun ? (
                      <BotTail
                        outline={failed ? "red" : isSelected ? "ink" : null}
                      />
                    ) : null}
                    <span className="sr-only">
                      {isNudge
                        ? "The team wrote, as a nudge: "
                        : byTeam
                          ? "The team wrote: "
                          : "The bot wrote: "}
                    </span>
                    <BotText
                      text={message.text}
                      decision={decision}
                      categories={categories}
                      animate={!firstIds.has(message.id)}
                      sentAt={message.createdAt}
                    />
                    {decision ? (
                      <button
                        type="button"
                        aria-pressed={selected === decision.id}
                        onClick={() => onSelect(decision.id)}
                        className="absolute inset-0 cursor-pointer rounded-bubble focus-visible:outline-offset-2"
                      >
                        <span className="sr-only">
                          How reply {number} was made
                        </span>
                      </button>
                    ) : null}
                  </div>
                  {failed && (reason || isLast) ? (
                    <div
                      role={firstIds.has(message.id) ? undefined : "alert"}
                      className="mt-2 max-w-[34rem]"
                    >
                      {reason ? (
                        <p className="text-[15px] text-grey">
                          {problemMessage(reason)}
                        </p>
                      ) : null}
                      {isLast && onAskAgain && !replying ? (
                        <Button
                          variant="outline"
                          size="small"
                          className="mt-2"
                          onClick={onAskAgain}
                        >
                          Ask again
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                  {isLast &&
                  canWrite &&
                  !replying &&
                  message.choices?.length ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {message.choices.map((choice) => (
                        <Button
                          key={choice}
                          variant="outline"
                          size="small"
                          onClick={() => onSend(choice)}
                        >
                          {choice}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </li>
              </Fragment>
            );
          })}
        </ol>
        {replying ? (
          <div aria-hidden="true" className="mb-2 flex">
            <span className="relative flex gap-1 rounded-bubble rounded-bl-none bg-bubble px-4 py-3.5">
              <BotTail outline={null} />
              {[0, 1, 2].map((dot) => (
                <span
                  key={dot}
                  aria-hidden="true"
                  className="dot size-2 rounded-full bg-grey"
                  style={{ animationDelay: `${dot * 0.2}s` }}
                />
              ))}
            </span>
          </div>
        ) : null}
      </div>
    </>
  );
}

/** The reply, with a card for a new lead or ticket in place of plain lines. */
function BotText({
  text,
  decision,
  categories,
  animate,
  sentAt,
}: {
  text: string;
  decision: ScreenDecision | undefined;
  categories: Map<string, Category>;
  animate: boolean;
  sentAt: Date | string;
}) {
  const done = decision?.done;
  const lead = done?.lead?.status === "created" ? done.lead : null;
  const parts = lead ? splitReadBack(text, lead) : null;
  const newTickets = (done?.tickets ?? []).filter(
    ({ status }) => status === "created"
  );

  // The time sits in the last line of text, or under a card that ends the message.
  const endsInCard = newTickets.length > 0 || (parts !== null && !parts.after);
  const time = <SentAt time={sentAt} tone="dark" />;
  return (
    <>
      {parts ? (
        <>
          {parts.before ? (
            <p className="whitespace-pre-wrap">{parts.before}</p>
          ) : null}
          <CallRequestCard lead={lead!} animate={animate} />
          {parts.after ? (
            <p className="whitespace-pre-wrap">
              {parts.after}
              {endsInCard ? null : time}
            </p>
          ) : null}
        </>
      ) : (
        <p className="whitespace-pre-wrap">
          {text}
          {endsInCard ? null : time}
        </p>
      )}
      {newTickets.map(({ number }) => (
        <TicketCard
          key={number}
          number={number}
          category={categories.get(number) ?? "Other"}
          animate={animate}
        />
      ))}
      {endsInCard ? <SentAt time={sentAt} tone="dark" below /> : null}
    </>
  );
}

/**
 * The time a message was sent, in India, at the bottom right of its bubble. In
 * a line of text it keeps room for itself at the end of the line, so the text
 * never runs under it; under a card it takes a line of its own.
 */
function SentAt({
  time,
  tone,
  below = false,
}: {
  time: Date | string;
  tone: "light" | "dark";
  below?: boolean;
}) {
  const label = (
    <time
      dateTime={new Date(time).toISOString()}
      className={cn(
        "text-[13px] leading-none whitespace-nowrap",
        tone === "light" ? "text-white/75" : "text-grey"
      )}
    >
      <span className="sr-only">, sent at </span>
      {clockTime(time)}
    </time>
  );
  if (below) return <span className="-mt-1 block text-right">{label}</span>;
  return (
    <>
      <span aria-hidden="true" className="inline-block w-16" />
      <span className="absolute right-3.5 bottom-2">{label}</span>
    </>
  );
}

function CallRequestCard({
  lead,
  animate,
}: {
  lead: CreatedLead;
  animate: boolean;
}) {
  const years = lead.yearsOfExperience === 1 ? "year" : "years";
  const rows = [
    ["Program", lead.program],
    ["Name", lead.name],
    ["Email", lead.email],
    ["Phone", lead.phone],
    ["Experience", `${lead.yearsOfExperience} ${years}`],
    ["Role", lead.currentRole],
  ];
  return (
    <div
      className={cn(
        "my-3 overflow-hidden rounded-card border border-line bg-white",
        animate && "rise"
      )}
    >
      <div className="flex items-center gap-3 border-b border-dashed border-plum/50 bg-plum-tint px-4 py-3">
        <span className="text-plum">
          <Icon name="phone" />
        </span>
        <p>
          <span className="block font-semibold">Call request</span>
          <span className="block text-[15px] text-grey">
            With the sales team
          </span>
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-4 py-3 text-[15px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-grey">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function TicketCard({
  number,
  category,
  animate,
}: {
  number: string;
  category: Category;
  animate: boolean;
}) {
  return (
    <div
      className={cn(
        "my-3 overflow-hidden rounded-card border border-line bg-white",
        animate && "rise"
      )}
    >
      <div className="flex items-center gap-3 border-b border-dashed border-plum/50 bg-plum-tint px-4 py-3">
        <span className="text-plum">
          <Icon name={CATEGORY_ICONS[category]} />
        </span>
        <p>
          <span className="block font-semibold">{ticketTitle(category)}</span>
          <span className="block text-[15px] text-grey">
            With the support team
          </span>
        </p>
      </div>
      <p className="px-4 py-2.5 text-[15px]">
        <span className="text-grey">Ticket </span>
        <span className="font-semibold">{number}</span>
      </p>
    </div>
  );
}

function EmptyChat({
  name,
  canWrite,
  asTeam,
  onSend,
}: {
  name: string | null;
  canWrite: boolean;
  asTeam: boolean;
  onSend: (text: string) => void;
}) {
  if (asTeam) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <h2 className="text-[22px] font-bold">No messages yet</h2>
        <p className="text-grey">Write to them first, as the team.</p>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <h2 className="text-[22px] font-bold">
        {name ? `You're ${name}` : "You're a new visitor"}
      </h2>
      <p className="text-grey">Start with one of these, or type anything.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {STARTERS.map((starter) => (
          <ReasonButton
            key={starter}
            variant="outline"
            reason={canWrite ? null : "Add your key first."}
            onClick={() => onSend(starter)}
          >
            {starter}
          </ReasonButton>
        ))}
      </div>
      <p className="mt-4 text-sm text-grey wide:hidden">{DEMO_WARNING}</p>
    </div>
  );
}

/**
 * The pointer on the last bot bubble of a run. It is drawn here, not in CSS,
 * so an outlined bubble's outline can run round it without a break. It sits
 * 8 px left of the bubble and 2 px below it, where a 2 px ring or border is.
 */
function BotTail({ outline }: { outline: "ink" | "red" | null }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 14"
      className={cn(
        "absolute -bottom-0.5 -left-2 h-3.5 w-3 overflow-visible",
        outline === "red" ? "fill-white" : "fill-bubble"
      )}
    >
      {outline ? (
        <>
          <path d="M12 1 1 13h11z" />
          <path
            d="M7.5 5.9 1 13h11"
            fill="none"
            strokeWidth="2"
            strokeLinejoin="round"
            className={outline === "red" ? "stroke-red" : "stroke-ink"}
          />
        </>
      ) : (
        <path d="M12 0 2 12h10z" />
      )}
    </svg>
  );
}
