"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callApi } from "./call-api";
import { Button } from "./ui/button";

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

  const change = async () => {
    if (sending) return;
    setSending(true);
    setError(null);
    const changed = await callApi("PATCH", `/api/tickets/${id}`, {
      closed: !closed,
    });
    setSending(false);
    if (changed.error !== null) setError(changed.error);
    else startTransition(() => router.refresh());
  };

  return (
    <span className="relative z-10 flex flex-col items-start gap-1 split:items-end">
      <Button
        variant="outline"
        size="small"
        aria-disabled={sending || undefined}
        onClick={change}
      >
        {closed ? "Reopen" : "Close"}
        <span className="sr-only"> ticket {number}</span>
      </Button>
      {error ? (
        <span role="alert" className="text-sm text-red split:text-right">
          {error}
        </span>
      ) : null}
    </span>
  );
}
