"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, useTransition } from "react";
import type { RecordResult } from "@/bot/record";
import { readingProblemMessage } from "@/problem-messages";
import { callApi } from "./call-api";
import type { ScreenChat } from "./chat-data";

/** How long it has to be quiet, so a few messages in a row are read at once. */
const QUIET_MS = 5_000;

/**
 * Has the LLM read what they told the team, once they have been quiet for a
 * moment. A reading that failed isn't tried again until they write more or
 * someone clicks Try again, so a problem can't keep spending.
 */
export function useReading(chat: ScreenChat, hasKey: boolean) {
  const { id: conversationId, toReadId } = chat;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const isReading = asking || refreshing;
  /** Not in the chat the server last sent us yet, or never reached it. */
  const [failure, setFailure] = useState<{
    toReadId: string | null;
    message: string;
  } | null>(null);
  const problem =
    failure && failure.toReadId === toReadId
      ? failure.message
      : savedProblem(chat);

  async function read() {
    if (isReading) return;
    setAsking(true);
    setFailure(null);
    const result = await callApi<RecordResult>(
      "POST",
      `/api/conversations/${conversationId}/record`
    );
    if (result.error !== null) setFailure({ toReadId, message: result.error });
    setAsking(false);
    startTransition(() => router.refresh());
  }

  const readNow = useEffectEvent(() => void read());
  const shouldRead = hasKey && !chat.isSample && !isReading && !problem;
  // Each new message starts the wait again. So does the end of a reading, or of
  // a wait for a reply that was being made, as long as something is unread.
  useEffect(() => {
    if (!shouldRead || !toReadId) return;
    const timer = setTimeout(readNow, QUIET_MS);
    return () => clearTimeout(timer);
  }, [shouldRead, toReadId]);

  return { isReading, problem, readAgain: () => void read() };
}

/** Why the last reading failed, unless they wrote more after it. */
function savedProblem({ decisions, messages, toReadId }: ScreenChat) {
  const last = decisions.findLast(({ isRecording }) => isRecording);
  // One the team's takeover cut short is simply read again.
  if (last?.outcome !== "failed" || last.error === "taken_over") return null;
  const unread = messages.find(({ id }) => id === toReadId);
  return unread && new Date(unread.createdAt) <= new Date(last.createdAt)
    ? readingProblemMessage(last.error)
    : null;
}
