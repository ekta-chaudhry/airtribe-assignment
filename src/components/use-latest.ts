"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef } from "react";
import { callApi } from "./call-api";

/** While the team has the chat, someone is waiting for a person to answer. */
const WITH_TEAM_MS = 3_000;
const WITH_BOT_MS = 10_000;

/**
 * Keeps an open chat up to date without a reload: asks every few seconds if
 * the chat changed, and reads it again only then. It asks nothing while the
 * tab is hidden. Coming back to the tab already reads the chat again.
 */
export function useLatest({
  conversationId,
  version,
  withTeam,
  isOver,
}: {
  conversationId: number;
  /** Of the chat on the screen. */
  version: string;
  withTeam: boolean;
  /** The sample chat never changes. */
  isOver: boolean;
}) {
  const router = useRouter();
  const isAsking = useRef(false);

  const check = useEffectEvent(async () => {
    if (isAsking.current || document.visibilityState !== "visible") return;
    isAsking.current = true;
    const latest = await callApi<{ version: string }>(
      "GET",
      `/api/conversations/${conversationId}/latest`
    );
    isAsking.current = false;
    // When it can't be reached, the next check tries again.
    if (latest.data && latest.data.version !== version) router.refresh();
  });

  useEffect(() => {
    if (isOver) return;
    const timer = setInterval(
      () => void check(),
      withTeam ? WITH_TEAM_MS : WITH_BOT_MS
    );
    return () => clearInterval(timer);
  }, [isOver, withTeam]);
}
