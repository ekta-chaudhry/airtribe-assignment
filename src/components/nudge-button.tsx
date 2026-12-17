"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { NUDGE_LIMIT } from "@/limits";
import { callApi } from "./call-api";
import { Button } from "./ui/button";
import { ReasonButton } from "./ui/reason-button";

/** What the server worked out for one row: the default message, or why not. */
export type NudgeState =
  { ok: true; program: string; text: string } | { ok: false; reason: string };

/**
 * Nudge on a Leads row. It opens a box with the default message, which the
 * team can change, and sends it as written. A row that can't be nudged keeps
 * the button, which says why.
 */
export function NudgeButton({
  contactId,
  programId,
  who,
  nudge,
}: {
  contactId: number;
  /** The row's own program, for an Unfinished row. */
  programId: number | null;
  /** Their name, or else their phone number. */
  who: string;
  nudge: NudgeState;
}) {
  const router = useRouter();
  const box = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const textId = useId();
  const countId = useId();
  const [text, setText] = useState(nudge.ok ? nudge.text : "");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  if (!nudge.ok) {
    return (
      <ReasonButton
        variant="outline"
        size="small"
        className="relative z-10"
        reason={nudge.reason}
      >
        Nudge<span className="sr-only"> {who}</span>
      </ReasonButton>
    );
  }

  const open = () => {
    setText(nudge.text);
    setError(null);
    box.current?.showModal();
  };
  const empty = text.trim() === "";
  const send = async () => {
    if (sending || empty) return;
    setSending(true);
    setError(null);
    const sent = await callApi<{ conversationId: number }>(
      "POST",
      "/api/nudges",
      { contactId, programId, text }
    );
    if (sent.error !== null) {
      setSending(false);
      setError(sent.error);
      return;
    }
    // Opens the new chat, so the tester can answer as this person.
    router.push(`/chat/${sent.data.conversationId}`);
  };

  return (
    <>
      <Button
        variant="outline"
        size="small"
        className="relative z-10"
        aria-haspopup="dialog"
        onClick={open}
      >
        Nudge<span className="sr-only"> {who}</span>
      </Button>
      <dialog
        ref={box}
        aria-labelledby={titleId}
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-card border border-line bg-white p-0 text-ink backdrop:bg-ink/40"
        // Once it is sending, it can't be taken back, so the box stays open.
        onCancel={(event) => {
          if (sending) event.preventDefault();
        }}
      >
        <form
          className="flex flex-col gap-3 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <h2 id={titleId} className="text-[22px] font-bold">
            Nudge {who}
          </h2>
          <p className="text-[15px] text-grey">
            About {nudge.program}. It starts a new chat and is sent exactly as
            written. They can answer “Yes, I&apos;m interested”, “Maybe later”
            or “No, thanks”.
          </p>
          <label htmlFor={textId} className="text-[15px] font-semibold">
            Message
          </label>
          <textarea
            id={textId}
            rows={6}
            maxLength={NUDGE_LIMIT}
            value={text}
            readOnly={sending}
            aria-describedby={countId}
            onChange={(event) => setText(event.target.value)}
            className="w-full resize-y rounded-control border border-control bg-white px-3 py-2 text-base text-ink"
          />
          <p id={countId} className="-mt-1 text-right text-sm text-grey">
            {text.length} of {NUDGE_LIMIT} characters
          </p>
          {error ? (
            <p role="alert" className="text-[15px] text-red">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              aria-disabled={sending || undefined}
              onClick={() => {
                if (!sending) box.current?.close();
              }}
            >
              Cancel
            </Button>
            <ReasonButton
              type="submit"
              reason={empty ? "Write a message first." : null}
              aria-disabled={sending || undefined}
            >
              {sending ? "Sending…" : "Send nudge"}
            </ReasonButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
