"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { callApi } from "./call-api";
import { KEY_INPUT_ID } from "./ids";
import { Button } from "./ui/button";

/** Focuses the key box once it is on the page, such as after a refresh. */
export function focusKeyBox() {
  const startedAt = Date.now();
  const tryNow = () => {
    const input = document.getElementById(KEY_INPUT_ID);
    if (input) input.focus();
    else if (Date.now() - startedAt < 3_000) requestAnimationFrame(tryNow);
  };
  tryNow();
}

/** "Add key" takes you to the key box. "Remove key" removes it. */
export function KeyButton({
  hasKey,
  keyBoxHref,
}: {
  hasKey: boolean;
  keyBoxHref: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    const result = await callApi("DELETE", "/api/key");
    setBusy(false);
    setError(result.error);
    if (result.error) return;
    router.refresh();
    focusKeyBox();
  }

  if (!hasKey) {
    return (
      <Button
        variant="outline"
        onClick={() => {
          if (document.getElementById(KEY_INPUT_ID)) focusKeyBox();
          else router.push(keyBoxHref);
        }}
      >
        Add key
      </Button>
    );
  }
  return (
    <>
      <Button variant="outline" onClick={remove} aria-disabled={busy}>
        Remove key
      </Button>
      {error ? (
        <p role="alert" className="sr-only">
          {error}
        </p>
      ) : null}
    </>
  );
}
