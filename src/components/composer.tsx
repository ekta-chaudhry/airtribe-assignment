"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MESSAGE_LIMIT } from "@/limits";
import { PROBLEMS } from "@/problem-messages";
import { callApi } from "./call-api";
import { MESSAGE_BOX_ID, KEY_INPUT_ID, SAMPLE_START_ID } from "./ids";
import { focusKeyBox } from "./key-button";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ReasonButton } from "./ui/reason-button";
import { cn } from "./ui/cn";
import type { Sender, useSending } from "./use-sending";

/**
 * The message box, or the key box in its place when there is no key. The
 * sample chat has ended, so it offers a chat of their own instead, and the key
 * box only once they ask for it with "Add key".
 */
export function Composer({
  sending,
  text,
  setText,
  hasKey,
  isSample,
  focusKey,
  addsKey,
  who,
  withTeam,
  botHasIt,
  sender,
  setSender,
  onTakeOver,
}: {
  sending: ReturnType<typeof useSending>;
  text: string;
  setText: (text: string) => void;
  hasKey: boolean;
  isSample: boolean;
  focusKey: boolean;
  /** They asked to add a key, so the LLM can read along with the team. */
  addsKey: boolean;
  /** The person's name, if we know it. */
  who: string | null;
  withTeam: boolean;
  /** False too while a takeover is on its way. */
  botHasIt: boolean;
  /** Who the next message is from. */
  sender: Sender;
  setSender: (sender: Sender) => void;
  onTakeOver: () => void;
}) {
  const asTeam = sender === "team";
  if (isSample) {
    return !hasKey && focusKey ? <KeyBox autoFocus /> : <SampleEnded />;
  }
  // Only the bot needs a key. A text for the team stays in sight without one.
  if (!hasKey && !withTeam && !asTeam) return <KeyBox autoFocus={focusKey} />;
  const { notice, replying, saving } = sending;
  const lostTheChat = asTeam && botHasIt;

  async function send() {
    if (!text.trim() || saving || lostTheChat) return;
    if (await sending.send(text, sender)) setText("");
  }

  return (
    <>
      {!hasKey && addsKey ? <KeyBox autoFocus={false} toReadAlong /> : null}
      <div className="border-t border-line bg-white px-4 pt-3 pb-4 split:px-6">
        {notice && notice.kind !== "with_bot" ? (
          <NoticeBar sending={sending} send={send} />
        ) : null}
        {lostTheChat ? (
          <Notice message={PROBLEMS.with_bot[1]}>
            <Button size="small" variant="outline" onClick={onTakeOver}>
              Take over
            </Button>
          </Notice>
        ) : null}
        {withTeam || asTeam ? (
          <WriteAs who={who} sender={sender} setSender={setSender} />
        ) : null}
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label htmlFor={MESSAGE_BOX_ID} className="sr-only">
            {asTeam ? "Message from the team" : "Message"}
          </label>
          <textarea
            id={MESSAGE_BOX_ID}
            rows={1}
            maxLength={MESSAGE_LIMIT}
            readOnly={saving}
            value={text}
            placeholder={
              asTeam
                ? "Write as the team"
                : replying && !withTeam
                  ? "Keep writing, the bot reads it all"
                  : "Write a message"
            }
            onChange={(event) => {
              setText(event.target.value);
              sending.edited();
            }}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter starts a new line.
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none rounded-control border border-control px-3 py-2 text-base read-only:bg-bubble/50"
          />
          <ReasonButton
            type="submit"
            reason={
              lostTheChat
                ? "Take over the chat first."
                : text.trim()
                  ? null
                  : "Write a message first."
            }
          >
            {saving ? "Sending…" : "Send"}
          </ReasonButton>
        </form>
      </div>
    </>
  );
}

const SENDERS: Sender[] = ["team", "contact"];

/** While the team has the chat, one page can write for both sides. */
function WriteAs({
  who,
  sender,
  setSender,
}: {
  who: string | null;
  sender: Sender;
  setSender: (sender: Sender) => void;
}) {
  return (
    <fieldset className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
      <legend className="float-left text-grey">Write as</legend>
      <div className="flex min-w-0 rounded-control border border-control p-0.5">
        {SENDERS.map((value) => (
          <label
            key={value}
            className={cn(
              "flex min-h-8 min-w-0 cursor-pointer items-center rounded-[6px] px-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
              value === sender
                ? "bg-ink font-semibold text-white"
                : "hover:bg-bubble"
            )}
          >
            <input
              type="radio"
              name="write-as"
              value={value}
              checked={value === sender}
              onChange={() => setSender(value)}
              className="sr-only"
            />
            <span className="truncate">
              {value === "team" ? "The team" : (who ?? "The visitor")}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Something to sort out before the next message, with the button for it. */
function Notice({
  message,
  children,
}: {
  message: string;
  children: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-red px-3 py-2 text-[15px] text-red"
    >
      <p className="min-w-0 flex-1 basis-60">{message}</p>
      {children}
    </div>
  );
}

function NoticeBar({
  sending,
  send,
}: {
  sending: ReturnType<typeof useSending>;
  send: () => Promise<void>;
}) {
  const router = useRouter();
  const notice = sending.notice!;

  async function switchKey() {
    await callApi("DELETE", "/api/key");
    sending.clearNotice();
    router.refresh();
    focusKeyBox();
  }

  return (
    <Notice message={notice.message}>
      {notice.kind === "not_sent" ? (
        <Button size="small" variant="outline" onClick={() => void send()}>
          Try again
        </Button>
      ) : null}
      {notice.kind === "key" ? (
        <Button size="small" variant="outline" onClick={switchKey}>
          Use another key
        </Button>
      ) : null}
      {notice.kind === "no_reply" ||
      (notice.kind === "key" && notice.code === "out_of_credit") ? (
        <Button
          size="small"
          variant="outline"
          onClick={() => void sending.askForReply()}
        >
          Ask again
        </Button>
      ) : null}
    </Notice>
  );
}

/** The sample chat's place for the message box. */
function SampleEnded() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line bg-white px-4 pt-3 pb-4 split:px-6">
      <p className="min-w-0 flex-1 basis-60 text-[15px]">
        This is a finished example. Start your own chat to try the bot.
      </p>
      <Button asChild>
        <Link id={SAMPLE_START_ID} href="/new">
          Start your own chat
        </Link>
      </Button>
    </div>
  );
}

/** Takes the message box's place until a key is added. */
function KeyBox({
  autoFocus,
  toReadAlong = false,
}: {
  autoFocus: boolean;
  /** Above the message box, while the team has the chat. */
  toReadAlong?: boolean;
}) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  async function add() {
    if (!key.trim() || busy) return;
    setBusy(true);
    const result = await callApi("POST", "/api/key", { key });
    setBusy(false);
    setError(result.error);
    if (result.error) return;
    setKey("");
    router.refresh();
    // The message box takes the key box's place, or in the sample chat, the
    // button to start their own.
    const startedAt = Date.now();
    const focusNext = () => {
      const next =
        document.getElementById(MESSAGE_BOX_ID) ??
        document.getElementById(SAMPLE_START_ID);
      if (next) next.focus();
      else if (Date.now() - startedAt < 3_000) requestAnimationFrame(focusNext);
    };
    focusNext();
  }

  return (
    <form
      className="border-t border-line bg-white px-4 pt-3 pb-4 split:px-6"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <p className="mb-2 text-[15px]">
        <label htmlFor={KEY_INPUT_ID} className="font-semibold">
          {toReadAlong
            ? "Add your OpenRouter key, so the LLM can read along."
            : "Add your OpenRouter key to chat."}
        </label>{" "}
        <span className="text-grey">
          Looking around works without one. We keep it encrypted in a cookie for
          7 days, never in our database.
        </span>
      </p>
      <div className="flex gap-2">
        <Input
          ref={input}
          id={KEY_INPUT_ID}
          type="password"
          autoComplete="off"
          placeholder="Paste your key here"
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
        <ReasonButton
          type="submit"
          variant="outline"
          reason={key.trim() ? null : "Paste your key first."}
        >
          {busy ? "Checking…" : "Add key"}
        </ReasonButton>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[15px] text-red">
          {error}
        </p>
      ) : null}
    </form>
  );
}
