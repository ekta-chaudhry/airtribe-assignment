import Link from "next/link";
import { notFound } from "next/navigation";
import { hasKey } from "@/app/has-key";
import { KeyForm } from "@/components/key-form";
import { MessageBox } from "@/components/message-box";
import { parseId } from "@/conversation-id";
import { readConversation } from "@/db/conversations";

export const dynamic = "force-dynamic";

export default async function Chat({ params }: PageProps<"/chat/[id]">) {
  const id = parseId((await params).id);
  const [chat, keyIsSaved] = await Promise.all([
    id ? readConversation(id) : null,
    hasKey(),
  ]);
  if (!chat) notFound();

  return (
    <main>
      <p>
        <Link href="/">All chats</Link>
      </p>
      <h1>
        Chat {chat.id}: {chat.name ?? "Name unknown"}, {chat.phone}
      </h1>
      <p>
        {chat.enrolledProgram
          ? `Enrolled in ${chat.enrolledProgram}, Cohort ${chat.cohort}`
          : "Visitor, not enrolled"}
      </p>
      <KeyForm hasKey={keyIsSaved} />

      <h2>Messages</h2>
      {chat.messages.length === 0 ? (
        <p>No messages yet. Write the first one below.</p>
      ) : null}
      <ul>
        {chat.messages.map((message) => (
          <li key={message.id} id={`message-${message.id}`}>
            <strong>{message.sender === "bot" ? "Bot" : "Person"}:</strong>{" "}
            <span style={{ whiteSpace: "pre-wrap" }}>{message.text}</span>
            {message.decisionId ? ` (decision ${message.decisionId})` : null}
          </li>
        ))}
      </ul>
      <MessageBox
        conversationId={chat.id}
        hasKey={keyIsSaved}
        choices={chat.messages.at(-1)?.choices ?? []}
        hasUnanswered={chat.messages.some((message) => !message.decisionId)}
      />

      <h2>What the bot decided</h2>
      {chat.decisions.length === 0 ? <p>Nothing yet.</p> : null}
      {chat.decisions.map((decision) => (
        <section key={decision.id}>
          <h3>Decision {decision.id}</h3>
          <pre style={{ whiteSpace: "pre-wrap" }}>
            {JSON.stringify(
              {
                outcome: decision.outcome,
                error: decision.error,
                understood: decision.understood,
                done: decision.done,
              },
              null,
              2
            )}
          </pre>
          {decision.calls.length === 0 ? (
            <p>
              {decision.outcome === "working"
                ? "No LLM call has finished yet."
                : "No LLM call: this is a sample chat."}
            </p>
          ) : null}
          {decision.calls.map((call) => (
            <div key={call.id}>
              <p>
                LLM call: {call.purpose}, attempt {call.attempt}, {call.model},{" "}
                {call.inputTokens ?? "unknown"} tokens in,{" "}
                {call.outputTokens ?? "unknown"} out,{" "}
                {call.costUsd === null
                  ? "cost unknown"
                  : `$${call.costUsd.toFixed(6)}`}
                , {call.durationMs} ms, {call.outcome}
                {call.error ? ` (${call.error})` : null}
              </p>
              <details>
                <summary>Exact prompt and answer</summary>
                <pre style={{ whiteSpace: "pre-wrap" }}>
                  {JSON.stringify(call.prompt, null, 2)}
                </pre>
                <pre style={{ whiteSpace: "pre-wrap" }}>{call.answer}</pre>
              </details>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
