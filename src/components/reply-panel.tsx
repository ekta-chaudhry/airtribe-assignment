"use client";

import { useState } from "react";
import { problemMessage, readingProblemMessage } from "@/problem-messages";
import { type ScreenChat, type ScreenDecision } from "./chat-data";
import { Icon } from "./icons";
import { cn } from "./ui/cn";
import {
  chatTotals,
  costInWords,
  doneInWords,
  droppedInWords,
  recordedInWords,
  secondsInWords,
  understoodInWords,
} from "./words";

/**
 * How the chosen reply was made: what came in, what the bot made of it, what it
 * did. Or the same for a reading, which sends nothing.
 */
export function ReplyPanel({
  chat,
  selected,
  onSelect,
}: {
  chat: ScreenChat;
  selected: number | null;
  onSelect: (decisionId: number) => void;
}) {
  const { decisions } = chat;
  const at = decisions.findIndex(({ id }) => id === selected);
  const decision = at < 0 ? undefined : decisions[at];

  return (
    <section
      aria-labelledby="reply-heading"
      className="border-t border-line px-5 py-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="reply-heading" className="text-sm text-grey">
          {decision?.isRecording
            ? "How the LLM read along"
            : "How this reply was made"}
        </h2>
        {decisions.length > 1 && decision ? (
          <div className="flex items-center gap-1 text-sm text-grey">
            <StepButton
              label="Earlier reply or reading"
              icon="back"
              to={decisions[at - 1]?.id}
              onSelect={onSelect}
            />
            <span aria-live="polite">
              {at + 1} of {decisions.length}
            </span>
            <StepButton
              label="Later reply or reading"
              icon="next"
              to={decisions[at + 1]?.id}
              onSelect={onSelect}
            />
          </div>
        ) : null}
      </div>
      {decision ? (
        decision.isRecording ? (
          <ReadingSteps key={decision.id} chat={chat} decision={decision} />
        ) : (
          <ReplySteps key={decision.id} chat={chat} decision={decision} />
        )
      ) : (
        <p className="mt-3 text-[15px] text-grey">
          Send a message. This will show how the bot read it, and what it did
          next.
        </p>
      )}
    </section>
  );
}

function StepButton({
  label,
  icon,
  to,
  onSelect,
}: {
  label: string;
  icon: "back" | "next";
  to: number | undefined;
  onSelect: (decisionId: number) => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={to === undefined}
      onClick={() => to !== undefined && onSelect(to)}
      className="flex size-8 items-center justify-center rounded-control text-ink hover:bg-bubble aria-disabled:cursor-not-allowed aria-disabled:text-control"
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

/** A nudge is the team's own message, so the bot read and decided nothing. */
const NUDGE_STEPS = {
  wrote: "Nothing: the team wrote this nudge",
  understood: "Nothing to read",
  did: ["Sent the team's nudge, as written"],
};

/** Someone on the team answered, so the bot did nothing either. */
const TEAM_STEPS = {
  wrote: null,
  understood: "Nothing: the team answered this",
  did: ["Sent the team's message, as written"],
};

type StepsProps = { chat: ScreenChat; decision: ScreenDecision };

function ReplySteps({ chat, decision }: StepsProps) {
  const wrote = chat.messages.filter(
    ({ sender, decisionId }) =>
      sender === "contact" && decisionId === decision.id
  );
  // A failed reply answers nothing. What it read was answered later, or not yet.
  const read =
    wrote.length || decision.outcome !== "failed"
      ? wrote
      : chat.messages.filter(
          ({ sender, decisionId, createdAt }) =>
            sender === "contact" &&
            (decisionId === null || decisionId > decision.id) &&
            new Date(createdAt) <= new Date(decision.createdAt)
        );
  const byTeam = decision.isNudge
    ? NUDGE_STEPS
    : chat.messages.some(
          ({ sender, decisionId }) =>
            sender === "team" && decisionId === decision.id
        )
      ? TEAM_STEPS
      : null;
  const takenOver = decision.error === "taken_over";
  const working = decision.outcome === "working";
  const failed = decision.outcome === "failed";

  return (
    <>
      <ol className="mt-3">
        <Step title="What they wrote">
          <p className="whitespace-pre-wrap">
            {byTeam?.wrote ??
              (read.map(({ text }) => text).join("\n") || "Nothing new")}
          </p>
        </Step>
        <Step title="What the bot understood">
          <p className={cn(working && "text-grey")}>
            {working
              ? "Reading it now…"
              : byTeam
                ? byTeam.understood
                : takenOver && !decision.understood
                  ? "It hadn't finished reading."
                  : decision.error === "declined"
                    ? "It wouldn't answer this."
                    : understoodInWords(decision.understood)}
          </p>
        </Step>
        {working ? null : (
          <Step title="What the bot did" plum>
            {failed && !takenOver ? (
              <p className="text-red">
                Nothing. The reply failed: {problemMessage(decision.error)}
              </p>
            ) : (
              <Lines
                lines={
                  byTeam?.did ??
                  (takenOver ? droppedInWords : doneInWords)(decision.done)
                }
              />
            )}
          </Step>
        )}
      </ol>
      <Calls decision={decision} />
    </>
  );
}

/** What the LLM read while the team had the chat, and what our code saved. */
function ReadingSteps({ chat, decision }: StepsProps) {
  const working = decision.outcome === "working";
  const failed = decision.outcome === "failed";
  // One that failed has read nothing. It tried what was unread by then.
  const read = chat.messages.filter(({ sender, readBy, createdAt }) =>
    working || failed
      ? sender === "contact" &&
        (readBy === null || readBy > decision.id) &&
        new Date(createdAt) <= new Date(decision.createdAt)
      : readBy === decision.id
  );
  return (
    <>
      <ol className="mt-3">
        <Step title="What they wrote">
          <p className="whitespace-pre-wrap">
            {read.map(({ text }) => text).join("\n")}
          </p>
        </Step>
        <Step title="What the LLM understood">
          <p className={cn(working && "text-grey")}>
            {working
              ? "Reading it now…"
              : failed
                ? "It didn't finish reading."
                : decision.error === "declined"
                  ? "It wouldn't read this."
                  : understoodInWords(decision.understood)}
          </p>
        </Step>
        {working ? null : (
          <Step title="What was saved" plum>
            {failed ? (
              <p className="text-red">
                Nothing. {readingProblemMessage(decision.error)}
              </p>
            ) : (
              <Lines
                lines={recordedInWords(decision.understood, decision.done)}
              />
            )}
          </Step>
        )}
      </ol>
      <Calls decision={decision} />
    </>
  );
}

function Lines({ lines }: { lines: string[] }) {
  return (
    <ul className="flex flex-col items-start gap-1.5">
      {lines.map((line) => (
        <li
          key={line}
          className="rounded-control bg-plum-tint px-2 py-0.5 font-semibold text-plum"
        >
          {line}
        </li>
      ))}
    </ul>
  );
}

/** The time and cost, and the LLM calls behind them. */
function Calls({ decision }: { decision: ScreenDecision }) {
  const [showCalls, setShowCalls] = useState(false);
  const totals = chatTotals([decision]);
  return (
    <>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pl-5 text-sm text-grey">
        <span>
          {totals.calls === 0
            ? "No LLM call: this reply was made without one."
            : `${secondsInWords(totals.durationMs)} and ${costInWords(totals.costUsd)}`}
        </span>
        {totals.calls ? (
          <button
            type="button"
            aria-expanded={showCalls}
            onClick={() => setShowCalls((shown) => !shown)}
            className="min-h-6 cursor-pointer text-ink underline underline-offset-4"
          >
            {showCalls ? "Hide" : "Show"} the {totals.calls} LLM{" "}
            {totals.calls === 1 ? "call" : "calls"}
          </button>
        ) : null}
      </div>
      {showCalls ? (
        <ul className="mt-3 space-y-3">
          {decision.calls.map((call) => (
            <Call key={call.id} call={call} />
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Step({
  title,
  plum = false,
  children,
}: {
  title: string;
  plum?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="relative border-l border-line pb-4 pl-5 last:border-transparent">
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-1.5 -left-[4.5px] size-2 rounded-full",
          plum ? "bg-plum" : "bg-control"
        )}
      />
      <h3 className="text-sm text-grey">{title}</h3>
      <div className="mt-0.5 text-[15px]">{children}</div>
    </li>
  );
}

const PURPOSES: Record<string, string> = {
  understand: "Understand the messages",
  record: "Read along with the team",
  write_reply: "Write the reply",
};

type Call = ScreenDecision["calls"][number];

/** One LLM call. Its exact prompt and answer load only when opened. */
function Call({ call }: { call: Call }) {
  const [open, setOpen] = useState<"prompt" | "answer" | null>(null);
  const [loaded, setLoaded] = useState<{
    prompt: unknown;
    answer: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function show(part: "prompt" | "answer") {
    setOpen((shown) => (shown === part ? null : part));
    if (loaded) return;
    try {
      const response = await fetch(`/api/llm-calls/${call.id}`);
      if (!response.ok) throw new Error();
      setLoaded(await response.json());
    } catch {
      setError("We couldn't load it. Try again.");
    }
  }

  const tokens =
    call.inputTokens === null
      ? "tokens unknown"
      : `${call.inputTokens.toLocaleString("en")} tokens in, ${call.outputTokens?.toLocaleString("en") ?? "?"} out`;
  return (
    <li className="rounded-card border border-line p-3 text-sm">
      <p className="font-semibold">
        {PURPOSES[call.purpose] ?? call.purpose}
        {call.attempt > 1 ? `, try ${call.attempt}` : null}
      </p>
      <p className="text-grey">
        {call.model} · {tokens} ·{" "}
        {call.costUsd === null ? "cost unknown" : costInWords(call.costUsd)} ·{" "}
        {secondsInWords(call.durationMs)}
      </p>
      {call.outcome === "ok" ? null : (
        <p className="text-red">
          {call.outcome === "declined"
            ? "The model wouldn't answer this."
            : `Failed: ${problemMessage(call.outcome)}`}
          {call.error ? ` (${call.error})` : null}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        {(["prompt", "answer"] as const).map((part) => (
          <button
            key={part}
            type="button"
            aria-expanded={open === part}
            onClick={() => void show(part)}
            className="min-h-8 cursor-pointer rounded-control border border-control px-3 hover:bg-bubble"
          >
            {part === "prompt" ? "Prompt" : "Answer"}
          </button>
        ))}
      </div>
      {open && error ? (
        <p role="alert" className="mt-2 text-red">
          {error}
        </p>
      ) : null}
      {open && !error ? (
        <pre
          tabIndex={0}
          aria-label={
            open === "prompt" ? "The exact prompt" : "The exact answer"
          }
          className="mt-2 max-h-96 overflow-auto rounded-control bg-bubble p-3 text-[13px] whitespace-pre-wrap"
        >
          {!loaded
            ? "Loading…"
            : open === "prompt"
              ? JSON.stringify(loaded.prompt, null, 2)
              : prettyAnswer(loaded.answer)}
        </pre>
      ) : null}
    </li>
  );
}

/** The answer is JSON for the first call, so it is easier to read spaced out. */
function prettyAnswer(answer: string | null) {
  if (answer === null) return "No answer came back.";
  try {
    return JSON.stringify(JSON.parse(answer), null, 2);
  } catch {
    return answer;
  }
}

/** The cost and calls of the whole chat, at the bottom of the panel. */
export function WholeChat({ chat }: { chat: ScreenChat }) {
  const totals = chatTotals(chat.decisions);
  return (
    <p className="flex items-baseline justify-between gap-3 border-t border-line px-5 py-3 text-sm">
      <span className="font-semibold">Whole chat</span>
      <span className="text-grey">
        {costInWords(totals.costUsd)}, {totals.calls} LLM{" "}
        {totals.calls === 1 ? "call" : "calls"}
      </span>
    </p>
  );
}
