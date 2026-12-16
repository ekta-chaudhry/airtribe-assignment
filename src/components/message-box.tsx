"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MESSAGE_LIMIT } from "@/limits";
import { callApi } from "./call-api";

export function MessageBox({
  conversationId,
  hasUnanswered,
}: {
  conversationId: number;
  hasUnanswered: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Kept until the message is saved, so trying again can't save it twice.
  const messageId = useRef<string | null>(null);
  const path = `/api/conversations/${conversationId}`;

  async function askForReply() {
    setBusy(true);
    setError(null);
    const result = await callApi("POST", `${path}/reply`);
    setBusy(false);
    setError(result.error);
    router.refresh();
  }

  async function send() {
    setBusy(true);
    messageId.current ??= crypto.randomUUID();
    const result = await callApi("POST", `${path}/messages`, {
      id: messageId.current,
      text,
    });
    if (result.error) {
      setBusy(false);
      setError(result.error);
      return;
    }
    messageId.current = null;
    setText("");
    router.refresh();
    await askForReply();
  }

  return (
    <section>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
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
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              messageId.current = null;
            }}
          />
        </label>
        <br />
        <button disabled={busy}>Send</button>
      </form>
      <p role="status">{busy ? "The bot is replying…" : null}</p>
      {error ? <p role="alert">{error}</p> : null}
      {hasUnanswered && !busy ? (
        <button onClick={askForReply}>Ask for the reply</button>
      ) : null}
    </section>
  );
}
