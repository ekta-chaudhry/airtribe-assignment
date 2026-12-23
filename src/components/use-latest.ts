"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef } from "react";
import { callApi } from "./call-api";

/** While the team has the chat, someone is waiting for a person to answer. */
const WITH_TEAM_MS = 3_000;
const WITH_BOT_MS = 10_000;

/** The time left may differ this much, for the time a request takes. */
const DRIFT_MS = 5_000;

/**
 * Keeps an open chat up to date without a reload: asks every few seconds if
 * the chat changed, and reads it again only then. It asks nothing while the
 * tab is hidden. Coming back to the tab already reads the chat again.
 */
export function useLatest({
  conversationId,
  version,
  withTeam,
  secondsLeft,
  isSample,
}: {
  conversationId: number;
  /** Of the chat on the screen. */
  version: string;
  withTeam: boolean;
  /** Until the bot takes the chat back, when the server drew this page. */
  secondsLeft: number | null;
  /** The sample chat never changes. */
  isSample: boolean;
}) {
  const router = useRouter();
  const isAsking = useRef(false);
  const endsAt = useRef<number | null>(null);
  useEffect(() => {
    endsAt.current =
      secondsLeft === null ? null : Date.now() + secondsLeft * 1_000;
  }, [version, secondsLeft]);

  const check = useEffectEvent(async () => {
    if (isAsking.current || document.visibilityState !== "visible") return;
    isAsking.current = true;
    const latest = await callApi<{
      version: string;
      secondsLeft: number | null;
    }>("GET", `/api/conversations/${conversationId}/latest`);
    isAsking.current = false;
    // When it can't be reached, the next check tries again.
    if (!latest.data) return;
    const { secondsLeft: left } = latest.data;
    // The browser's Back button shows the page as it was, with an old time left.
    const isLate =
      endsAt.current !== null &&
      left !== null &&
      Math.abs(endsAt.current - Date.now() - left * 1_000) > DRIFT_MS;
    if (latest.data.version !== version || isLate) router.refresh();
  });

  useEffect(() => {
    if (isSample) return;
    const timer = setInterval(
      () => void check(),
      withTeam ? WITH_TEAM_MS : WITH_BOT_MS
    );
    return () => clearInterval(timer);
  }, [isSample, withTeam]);
}
