import { CASES } from "@/components/cases";
import { ChatList } from "@/components/chat-list";
import { Chevron, Group, PageTitle, rowClass } from "@/components/grouped-list";
import { Icon } from "@/components/icons";
import { DEMO_WARNING } from "@/components/notices";
import { PhoneForm, StartRow } from "@/components/start-chat";
import { TopBar } from "@/components/top-bar";
import { listConversations } from "@/db/conversations";
import { readyMadePeople } from "@/db/seed-data";

// Read the database on every visit, so the chat list is never out of date.
export const dynamic = "force-dynamic";

export default async function NewChat() {
  const chats = await listConversations();
  return (
    <>
      <TopBar page="chats" />
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-56 flex-col border-r border-line split:flex wide:w-64">
          <ChatList chats={chats} onNewChatPage />
        </div>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-4xl px-4 py-6 split:px-8 split:py-10">
            <PageTitle>New chat</PageTitle>
            <p className="-mt-4 mb-6 text-[15px] text-grey wide:hidden">
              {DEMO_WARNING}
            </p>
            <Group icon="chat" title="Your own" sub="You write everything">
              <li className={rowClass}>
                <StartRow phone={null}>
                  <span className="block text-[17px] font-semibold">
                    New visitor
                  </span>
                  <span className="block text-[15px] text-grey">
                    The bot knows nothing about you yet
                  </span>
                </StartRow>
                <span className="ml-auto">
                  <Chevron />
                </span>
              </li>
              <li className={rowClass}>
                <PhoneForm />
              </li>
            </Group>
            <Group
              icon="case"
              title="Try a case"
              sub="First message is written"
            >
              {CASES.map((one) => (
                <li key={one.id} className={rowClass}>
                  <StartRow
                    phone={"phone" in one ? one.phone : null}
                    caseId={one.id}
                  >
                    <span className="block text-[17px] font-semibold">
                      {one.title}
                    </span>
                    <span className="block text-[15px] text-grey">
                      {one.about}
                    </span>
                  </StartRow>
                  <span className="ml-auto">
                    <Chevron />
                  </span>
                </li>
              ))}
            </Group>
            <Group
              icon="people"
              title="Chat as someone"
              sub="Shared by everyone"
            >
              {readyMadePeople.map((person) => (
                <li key={person.phone} className={rowClass}>
                  <span className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-bubble text-[15px] font-bold text-grey"
                    >
                      <Icon name="people" />
                    </span>
                    <StartRow phone={person.phone}>
                      <span className="block text-[17px] font-semibold">
                        {person.name}
                      </span>
                      <span className="block text-[15px] text-grey">
                        {person.about[0].toUpperCase() + person.about.slice(1)}
                      </span>
                    </StartRow>
                  </span>
                  <span className="ml-auto">
                    <Chevron />
                  </span>
                </li>
              ))}
            </Group>
          </div>
        </main>
      </div>
    </>
  );
}
