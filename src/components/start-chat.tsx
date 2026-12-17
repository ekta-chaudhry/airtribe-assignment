"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { callApi } from "./call-api";
import { stretchedLink } from "./grouped-list";
import { Input } from "./ui/input";
import { ReasonButton } from "./ui/reason-button";
import { cn } from "./ui/cn";

/**
 * Who a chat is with: the person with this number, someone new without one, or
 * someone new with a ready-made person's profile.
 */
type Who = { phone: string | null } | { copyOf: string };

/** Opens the chat, and a case with its first message written. */
function useStart() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start(who: Who, caseId?: string) {
    if (busy) return;
    setBusy(true);
    const { data, error } = await callApi<{ conversationId: number }>(
      "POST",
      "/api/conversations",
      who
    );
    setError(error);
    if (!data) return setBusy(false);
    router.push(
      `/chat/${data.conversationId}${caseId ? `?case=${caseId}` : ""}`
    );
  }
  return { busy, error, start };
}

/** A row whose whole area starts a chat. */
export function StartRow({
  who,
  caseId,
  children,
}: {
  who: Who;
  caseId?: string;
  children: ReactNode;
}) {
  const { busy, error, start } = useStart();
  return (
    <>
      <button
        type="button"
        aria-busy={busy}
        onClick={() => void start(who, caseId)}
        className={cn("cursor-pointer text-left", stretchedLink)}
      >
        {children}
      </button>
      {error ? (
        <p role="alert" className="relative z-10 text-[15px] text-red">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** "Your own": start with a phone number of your choice. */
export function PhoneForm() {
  const { busy, error, start } = useStart();
  const [phone, setPhone] = useState("");
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (phone.trim()) void start({ phone });
      }}
    >
      <label htmlFor="phone" className="text-[17px] font-semibold">
        Your own phone number
      </label>
      <div className="flex gap-2">
        <Input
          id="phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="98765 43210"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
        <ReasonButton
          type="submit"
          variant="outline"
          reason={phone.trim() ? null : "Write a phone number first."}
        >
          {busy ? "Starting…" : "Start"}
        </ReasonButton>
      </div>
      {error ? (
        <p role="alert" className="text-[15px] text-red">
          {error}
        </p>
      ) : null}
    </form>
  );
}
