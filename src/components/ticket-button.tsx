"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { callApi } from "./call-api";
import { Button } from "./ui/button";

/**
 * The ticket whose row is moving to another group, and whether it will then be
 * closed. Its button there takes the focus, so the keyboard stays on it and a
 * screen reader hears the change.
 */
let moving: { number: string; closed: boolean } | null = null;

/**
 * Close on an open ticket's row, Reopen on a closed one's. The person in the
 * chat hears nothing of it. The page reads the list again afterwards.
 */
export function TicketButton({
  id,
  number,
  closed,
}: {
  id: number;
  number: string;
  closed: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [, startTransition] = useTransition();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (moving?.number !== number || moving.closed !== closed) return;
    moving = null;
    button.current?.focus();
  }, [number, closed]);

  const change = async () => {
    if (sending) return;
    setSending(true);
    setError(null);
    const changed = await callApi("PATCH", `/api/tickets/${id}`, {
      closed: !closed,
    });
    setSending(false);
    if (changed.error !== null) return setError(changed.error);
    moving = { number, closed: !closed };
    startTransition(() => router.refresh());
  };

  return (
    <span className="relative z-10 flex flex-col items-start gap-1">
      <Button
        ref={button}
        variant="outline"
        size="small"
        aria-disabled={sending || undefined}
        onClick={change}
      >
        {closed ? "Reopen" : "Close"}
        <span className="sr-only"> ticket {number}</span>
      </Button>
      {error ? (
        <span role="alert" className="text-sm text-red">
          {error}
        </span>
      ) : null}
    </span>
  );
}
