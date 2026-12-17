"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ReplyResult } from "@/bot";
import { callApi } from "./call-api";

/** How long to wait while another tab's reply is being made. */
const BUSY_WAIT_MS = 2_000;

/** Problems with the key show as a notice above the message box. */
const KEY_PROBLEMS = ["key_missing", "key_invalid", "out_of_credit"];

export type Notice =
  /** The message wasn't saved. Its text stays in the box. */
  | { kind: "not_sent"; message: string }
  /** The key can't be used. The bot's own failures show in the chat instead. */
  | { kind: "key"; code: string; message: string }
  /** We couldn't even ask for the reply, such as when offline. */
  | { kind: "no_reply"; message: string };

/**
 * Sends messages and asks for replies, one at a time, until everything sent
 * is answered. People can keep writing while the bot is typing.
 */
export function useSending({
  conversationId,
  canReply,
  hasUnanswered,
}: {
  conversationId: number;
  canReply: boolean;
  hasUnanswered: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [replying, setReplying] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Sent and saved, but not yet in the chat the server last sent us. */
  const [sent, setSent] = useState<{ id: string; text: string }[]>([]);
  // Refs, because a reply that is already running has to see the latest value.
  const isReplying = useRef(false);
  const sentMeanwhile = useRef(false);
  // Kept until the message is saved, so trying again can't save it twice.
  const messageId = useRef<string | null>(null);
  const path = `/api/conversations/${conversationId}`;
  const isShown = useRef(true);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  async function askForReply() {
    if (isReplying.current) return;
    isReplying.current = true;
    setReplying(true);
    setNotice(null);
    let askAgain = false;
    try {
      do {
        sentMeanwhile.current = false;
        const result = await callApi<ReplyResult>("POST", `${path}/reply`);
        if (result.data?.status === "busy") {
          await new Promise((done) => setTimeout(done, BUSY_WAIT_MS));
          // Stop waiting once this chat is no longer on the screen.
          askAgain = isShown.current;
          continue;
        }
        if (result.error !== null) {
          if (result.code && KEY_PROBLEMS.includes(result.code)) {
            setNotice({
              kind: "key",
              code: result.code,
              message: result.error,
            });
          } else if (result.code === null) {
            setNotice({ kind: "no_reply", message: result.error });
          }
          // Any other failure is in the chat: the bot's sorry message says it.
        }
        router.refresh();
        askAgain =
          result.error === null &&
          (sentMeanwhile.current ||
            (result.data.status === "replied" && result.data.more));
      } while (askAgain);
    } finally {
      isReplying.current = false;
      setReplying(false);
    }
  }

  // A message can be left unanswered, for example because the page was closed.
  const answerWhatIsLeft = useEffectEvent(() => void askForReply());
  const shouldAnswer = canReply && hasUnanswered;
  useEffect(() => {
    if (!shouldAnswer) return;
    // React runs effects twice in development. The timer makes it ask once.
    const timer = setTimeout(answerWhatIsLeft);
    return () => clearTimeout(timer);
  }, [shouldAnswer]);

  // Another tab may have changed this chat, so coming back shows the latest.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [router]);

  /** A new text in the box is a new message, with an id of its own. */
  function edited() {
    messageId.current = null;
  }

  /** Saves the message and asks for the reply. True if it was saved. */
  async function send(text: string) {
    setSaving(true);
    messageId.current ??= crypto.randomUUID();
    const id = messageId.current;
    const result = await callApi("POST", `${path}/messages`, { id, text });
    setSaving(false);
    if (result.error !== null) {
      setNotice({ kind: "not_sent", message: result.error });
      return false;
    }
    setNotice(null);
    messageId.current = null;
    setSent((earlier) => [...earlier, { id, text }]);
    sentMeanwhile.current = true;
    router.refresh();
    void askForReply();
    return true;
  }

  return {
    saving,
    replying,
    notice,
    sent,
    send,
    edited,
    askForReply,
    clearNotice: () => setNotice(null),
  };
}
