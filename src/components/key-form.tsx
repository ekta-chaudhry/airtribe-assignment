"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { callApi } from "./call-api";

export function KeyForm({ hasKey }: { hasKey: boolean }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(method: "POST" | "DELETE") {
    setBusy(true);
    const body = method === "POST" ? { key } : undefined;
    const result = await callApi(method, "/api/key", body);
    setBusy(false);
    setError(result.error);
    if (result.error) return;
    setKey("");
    // Asks the server for this page again, now with or without the cookie.
    router.refresh();
  }

  return (
    <section>
      <h2>OpenRouter key</h2>
      {hasKey ? (
        <p>
          Your key is saved in this browser.{" "}
          <button disabled={busy} onClick={() => run("DELETE")}>
            Remove key
          </button>
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run("POST");
          }}
        >
          <p>
            The bot needs your OpenRouter key to reply. Without one, you can
            still read saved chats. We keep the key encrypted in a cookie for 7
            days, and never in our database.
          </p>
          <label>
            Key{" "}
            <input
              type="password"
              autoComplete="off"
              required
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          </label>{" "}
          <button disabled={busy}>{busy ? "Checking…" : "Add key"}</button>
        </form>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
