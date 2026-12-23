"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { callApi } from "./call-api";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";

/** Takes the chat over for the team, or hands it back to the bot. */
export function useTakeover(conversationId: number) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();
  const changing = saving || refreshing;

  /** True once it is saved. */
  async function change(takenOver: boolean) {
    if (changing) return false;
    setSaving(true);
    setError(null);
    const changed = await callApi(
      "PATCH",
      `/api/conversations/${conversationId}`,
      { takenOver }
    );
    setSaving(false);
    setError(changed.error);
    if (changed.error !== null) return false;
    startTransition(() => router.refresh());
    return true;
  }

  return { change, changing, error };
}

/** Take over in the chat's header, or Hand back while the team has the chat. */
export function TakeoverButton({
  withTeam,
  changing,
  onChange,
}: {
  withTeam: boolean;
  changing: boolean;
  onChange: (takenOver: boolean) => void;
}) {
  return (
    <Button
      variant="outline"
      className="shrink-0"
      aria-disabled={changing || undefined}
      onClick={() => onChange(!withTeam)}
    >
      {withTeam ? "Hand back" : "Take over"}
    </Button>
  );
}

/** Says that the team has the chat, and how long they have to answer. */
export function TakeoverBar({
  withTeam,
  secondsLeft,
  version,
  error,
}: {
  withTeam: boolean;
  secondsLeft: number | null;
  version: string;
  error: string | null;
}) {
  return (
    <>
      <div
        className={cn(
          "text-[15px]",
          withTeam && "border-b border-line bg-bubble px-4 py-2 split:px-6"
        )}
      >
        {/* Always there, so a screen reader hears it change. */}
        <p role="status" className="font-semibold">
          {withTeam ? "The team has this chat. The bot stays quiet." : ""}
        </p>
        {withTeam ? (
          <p>
            {secondsLeft === null ? (
              "Nobody is waiting for an answer."
            ) : (
              <>
                They are waiting. The bot takes the chat back in{" "}
                {/* A new time from the server starts a new countdown. */}
                <TimeLeft
                  key={`${version} ${secondsLeft}`}
                  seconds={secondsLeft}
                />
                .
              </>
            )}
          </p>
        ) : null}
      </div>
      {error ? (
        <p
          role="alert"
          className="border-b border-line px-4 py-2 text-[15px] text-red split:px-6"
        >
          {error}
        </p>
      ) : null}
    </>
  );
}

/** Counts down from the server's number, as this computer's clock may be off. */
function TimeLeft({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const endsAt = Date.now() + seconds * 1_000;
    const timer = setInterval(
      () => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1_000))),
      1_000
    );
    return () => clearInterval(timer);
  }, [seconds]);
  return (
    <span role="timer" className="font-semibold tabular-nums">
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </span>
  );
}
