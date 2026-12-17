import Link from "next/link";
import { LIST_LIMIT, type listConversations } from "@/db/conversations";
import { formatPhone } from "@/phone";
import { cn } from "./ui/cn";

type Chats = Awaited<ReturnType<typeof listConversations>>;

/** Every chat with its name or number, what it led to, and its last message. */
export function ChatList({
  chats,
  currentId,
  onNewChatPage = false,
}: {
  chats: Chats;
  currentId?: number;
  onNewChatPage?: boolean;
}) {
  // The sample comes first, so everyone finds the same example.
  const ordered = [
    ...chats.filter((chat) => chat.isSample),
    ...chats.filter((chat) => !chat.isSample),
  ];
  return (
    <nav aria-label="All chats" className="flex min-h-0 flex-1 flex-col">
      <div className="p-3">
        <Link
          href="/new"
          aria-current={onNewChatPage ? "page" : undefined}
          className="flex min-h-10 items-center justify-center rounded-control bg-ink px-4 font-semibold text-white hover:bg-ink/85"
        >
          New chat
        </Link>
      </div>
      {ordered.length === 0 ? (
        <p className="px-4 py-3 text-grey">
          No chats yet. Start one with New chat.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {ordered.map((chat) => {
            const label = chat.isSample
              ? "Sample"
              : chat.tickets.length
                ? chat.tickets.join(", ")
                : chat.hasLead
                  ? "Lead"
                  : null;
            const current = chat.id === currentId;
            return (
              <li key={chat.id}>
                <Link
                  href={`/chat/${chat.id}`}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "block border-b border-line px-4 py-2.5 hover:bg-bubble/60",
                    current && "bg-bubble"
                  )}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[15px] font-semibold">
                      {chat.name ?? formatPhone(chat.phone)}
                    </span>
                    {label ? (
                      <span className="shrink-0 text-[13px] text-grey">
                        {label}
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-sm text-grey">
                    {chat.lastMessage ?? "No messages yet"}
                  </span>
                </Link>
              </li>
            );
          })}
          {chats.length === LIST_LIMIT ? (
            <li className="px-4 py-3 text-sm text-grey">
              Showing the latest {LIST_LIMIT} chats. Leads and tickets still
              open older ones.
            </li>
          ) : null}
        </ul>
      )}
    </nav>
  );
}
