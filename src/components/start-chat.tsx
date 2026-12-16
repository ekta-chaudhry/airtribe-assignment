"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { callApi } from "./call-api";

type Person = { phone: string; name: string; about: string };

export function StartChat({ people }: { people: Person[] }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(phone: string) {
    setBusy(true);
    const { data, error } = await callApi<{ conversationId: number }>(
      "POST",
      "/api/conversations",
      { phone }
    );
    setBusy(false);
    setError(error);
    if (data) router.push(`/chat/${data.conversationId}`);
  }

  return (
    <section>
      <h2>Start a chat</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void start(phone);
        }}
      >
        <label>
          Phone number{" "}
          <input
            type="tel"
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </label>{" "}
        <button disabled={busy}>Start chat</button>
      </form>
      {error ? <p role="alert">{error}</p> : null}
      <p>Or chat as a made-up person:</p>
      <ul>
        {people.map((person) => (
          <li key={person.phone}>
            <button disabled={busy} onClick={() => start(person.phone)}>
              {person.name}
            </button>{" "}
            {person.about}
          </li>
        ))}
      </ul>
    </section>
  );
}
