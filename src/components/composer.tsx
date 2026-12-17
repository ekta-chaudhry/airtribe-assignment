"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MESSAGE_LIMIT } from "@/limits";
import { callApi } from "./call-api";
import { MESSAGE_BOX_ID, KEY_INPUT_ID, SAMPLE_START_ID } from "./ids";
import { focusKeyBox } from "./key-button";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ReasonButton } from "./ui/reason-button";
import type { useSending } from "./use-sending";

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
}: {
  sending: ReturnType<typeof useSending>;
  text: string;
  setText: (text: string) => void;
  hasKey: boolean;
  isSample: boolean;
  focusKey: boolean;
}) {
  if (isSample) {
    return !hasKey && focusKey ? <KeyBox autoFocus /> : <SampleEnded />;
  }
  if (!hasKey) return <KeyBox autoFocus={focusKey} />;
  const { notice, replying, saving } = sending;

  async function send() {
    if (!text.trim() || saving) return;
    if (await sending.send(text)) setText("");
  }

  return (
    <div className="border-t border-line bg-white px-4 pt-3 pb-4 split:px-6">
      {notice ? <NoticeBar sending={sending} send={send} /> : null}
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label htmlFor={MESSAGE_BOX_ID} className="sr-only">
          Message
        </label>
        <textarea
          id={MESSAGE_BOX_ID}
          rows={1}
          maxLength={MESSAGE_LIMIT}
          readOnly={saving}
          value={text}
          placeholder={
            replying ? "Keep writing, the bot reads it all" : "Write a message"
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
          reason={text.trim() ? null : "Write a message first."}
        >
          {saving ? "Sending…" : "Send"}
        </ReasonButton>
      </form>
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
    <div
      role="alert"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-red px-3 py-2 text-[15px] text-red"
    >
      <p className="min-w-0 flex-1 basis-60">{notice.message}</p>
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
    </div>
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
function KeyBox({ autoFocus }: { autoFocus: boolean }) {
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
          Add your OpenRouter key to chat.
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
