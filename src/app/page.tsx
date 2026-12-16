import Link from "next/link";
import { KeyForm } from "@/components/key-form";
import { StartChat } from "@/components/start-chat";
import { LIST_LIMIT, listConversations } from "@/db/conversations";
import { readyMadePeople } from "@/db/seed-data";
import { hasKey } from "./has-key";

// Read the database on every visit, so the list is never out of date.
export const dynamic = "force-dynamic";

const people = readyMadePeople.map(({ phone, name, about }) => ({
  phone,
  name,
  about,
}));

export default async function Home() {
  const [conversations, keyIsSaved] = await Promise.all([
    listConversations(),
    hasKey(),
  ]);

  return (
    <main>
      <h1>Program chat bot</h1>
      <p>
        <Link href="/leads">Leads</Link> <Link href="/tickets">Tickets</Link>
      </p>
      <KeyForm hasKey={keyIsSaved} />
      <StartChat people={people} />
      <section>
        <h2>Past chats</h2>
        {conversations.length === 0 ? (
          <p>No chats yet. Start one above.</p>
        ) : (
          <>
            {conversations.length === LIST_LIMIT ? (
              <p>
                Showing the latest {LIST_LIMIT} chats. Older ones still open by
                their link.
              </p>
            ) : null}
            <ul>
              {conversations.map((chat) => (
                <li key={chat.id}>
                  <Link href={`/chat/${chat.id}`}>
                    Chat {chat.id}: {chat.name ?? "Name unknown"}, {chat.phone}
                  </Link>{" "}
                  {chat.lastMessage ?? "No messages yet"}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
