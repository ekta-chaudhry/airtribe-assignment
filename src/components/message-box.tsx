"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ReplyResult } from "@/bot";
import { MESSAGE_LIMIT } from "@/limits";
import { callApi } from "./call-api";

/** How long to wait while another tab's reply is being made. */
const BUSY_WAIT_MS = 2_000;

export function MessageBox({
  conversationId,
  hasKey,
  hasUnanswered,
  choices,
}: {
  conversationId: number;
  hasKey: boolean;
  hasUnanswered: boolean;
  /** Answers to the bot's last question. Typing one works too. */
  choices: string[];
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [replying, setReplying] = useState(false);
  // Refs, because a reply that is already running has to see the latest value.
  const isReplying = useRef(false);
  const sentMeanwhile = useRef(false);
  // Kept until the message is saved, so trying again can't save it twice.
  const messageId = useRef<string | null>(null);
  const path = `/api/conversations/${conversationId}`;

  /** Asks for replies, one at a time, until everything sent is answered. */
  async function askForReply() {
    if (isReplying.current) return;
    isReplying.current = true;
    setReplying(true);
    setError(null);
    let askAgain: boolean;
    do {
      sentMeanwhile.current = false;
      const result = await callApi<ReplyResult>("POST", `${path}/reply`);
      if (result.data?.status === "busy") {
        await new Promise((done) => setTimeout(done, BUSY_WAIT_MS));
        askAgain = true;
        continue;
      }
      setError(result.error);
      router.refresh();
      askAgain =
        result.error === null &&
        (sentMeanwhile.current ||
          (result.data.status === "replied" && result.data.more));
    } while (askAgain);
    isReplying.current = false;
    setReplying(false);
  }

  // A message can be left unanswered, for example because the page was closed.
  const canAnswer = hasKey && hasUnanswered;
  const answerWhatIsLeft = useEffectEvent(() => void askForReply());
  useEffect(() => {
    if (!canAnswer) return;
    // React runs effects twice in development. The timer makes it ask once.
    const timer = setTimeout(answerWhatIsLeft);
    return () => clearTimeout(timer);
  }, [canAnswer]);

  // Another tab may have changed this chat, so coming back shows the latest.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [router]);

  function write(text: string) {
    setText(text);
    messageId.current = null;
  }

  async function send(text: string) {
    setSaving(true);
    messageId.current ??= crypto.randomUUID();
    const result = await callApi("POST", `${path}/messages`, {
      id: messageId.current,
      text,
    });
    setSaving(false);
    setError(result.error);
    if (result.error) return;
    messageId.current = null;
    sentMeanwhile.current = true;
    setText("");
    router.refresh();
    await askForReply();
  }

  return (
    <section>
      {choices.map((choice) => (
        <button
          key={choice}
          disabled={saving}
          onClick={() => {
            // In the box until it is saved, so a failed one can be sent again.
            if (choice !== text) write(choice);
            void send(choice);
          }}
        >
          {choice}
        </button>
      ))}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(text);
        }}
      >
        <label>
          Message
          <br />
          <textarea
            required
            rows={3}
            cols={60}
            maxLength={MESSAGE_LIMIT}
            readOnly={saving}
            value={text}
            onChange={(event) => write(event.target.value)}
          />
        </label>
        <br />
        <button disabled={saving}>Send</button>
      </form>
      <p role="status">{replying ? "The bot is replying…" : null}</p>
      {error ? <p role="alert">{error}</p> : null}
      {hasUnanswered && !replying ? (
        <button onClick={askForReply}>Ask for the reply</button>
      ) : null}
    </section>
  );
}
