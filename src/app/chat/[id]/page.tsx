import { notFound } from "next/navigation";
import { hasKey } from "@/app/has-key";
import { caseText } from "@/components/cases";
import { forTheScreen } from "@/components/chat-data";
import { ChatList } from "@/components/chat-list";
import { ChatScreen } from "@/components/chat-screen";
import { MESSAGES_ID } from "@/components/ids";
import { TopBar } from "@/components/top-bar";
import { parseId } from "@/conversation-id";
import { listConversations, readConversation } from "@/db/conversations";

// Read the database on every visit, so the chat is never out of date.
export const dynamic = "force-dynamic";

export default async function Chat({
  params,
  searchParams,
}: PageProps<"/chat/[id]">) {
  const [{ id: written }, query] = await Promise.all([params, searchParams]);
  const id = parseId(written);
  const [chat, chats, keyIsSaved] = await Promise.all([
    id ? readConversation(id) : null,
    listConversations(),
    hasKey(),
  ]);
  if (!chat) notFound();
  const one = (value: string | string[] | undefined) =>
    typeof value === "string" ? value : undefined;

  return (
    <>
      <a
        href={`#${MESSAGES_ID}`}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to the messages
      </a>
      <TopBar page="chats" />
      <ChatScreen
        key={chat.id}
        chat={forTheScreen(chat)}
        list={<ChatList chats={chats} currentId={chat.id} />}
        hasKey={keyIsSaved}
        openAt={one(query.m) ?? null}
        draft={chat.messages.length ? null : caseText(one(query.case))}
        focusKey={query.key !== undefined}
      />
    </>
  );
}
