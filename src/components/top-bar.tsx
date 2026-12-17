import Link from "next/link";
import { hasKey } from "@/app/has-key";
import { countLeadsAndTickets, sampleChatId } from "@/db/conversations";
import { KeyButton } from "./key-button";
import { DEMO_WARNING } from "./notices";
import { cn } from "./ui/cn";

type Page = "chats" | "leads" | "tickets";

/** On every page. Read again on each visit, so the counts are never stale. */
export async function TopBar({ page }: { page: Page }) {
  const [counts, keyIsSaved, sampleId] = await Promise.all([
    countLeadsAndTickets(),
    hasKey(),
    sampleChatId(),
  ]);
  const tabs = [
    { page: "chats", label: "Chats", href: "/", count: null, noun: null },
    {
      page: "leads",
      label: "Leads",
      href: "/leads",
      count: counts.leads,
      noun: ["lead", "leads"],
    },
    {
      page: "tickets",
      label: "Tickets",
      href: "/tickets",
      count: counts.tickets,
      noun: ["open ticket", "open tickets"],
    },
  ] as const;

  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-2 min-[360px]:gap-2 min-[360px]:px-3 split:gap-6 split:px-5">
      <Link
        href="/"
        className="hidden text-[19px] font-bold tracking-tight split:block"
      >
        Cohort chat
      </Link>
      <nav aria-label="Pages" className="flex h-full">
        {tabs.map((tab) => {
          const current = tab.page === page;
          return (
            <Link
              key={tab.page}
              href={tab.href}
              aria-current={current ? "page" : undefined}
              // Read as "Leads, 4 leads", not the label and a bare number.
              aria-label={
                tab.noun
                  ? `${tab.label}, ${tab.count} ${tab.noun[tab.count === 1 ? 0 : 1]}`
                  : undefined
              }
              className={cn(
                "flex h-full items-center gap-1 border-b-2 px-1.5 text-[14px] min-[360px]:gap-1.5 min-[360px]:px-2 min-[360px]:text-[15px] split:px-3",
                current
                  ? "border-ink font-semibold"
                  : "border-transparent text-grey hover:text-ink"
              )}
            >
              {tab.label}
              {tab.count === null ? null : (
                <span
                  className={cn(
                    "min-w-6 rounded-full px-1.5 text-center text-[13px] leading-6 font-semibold",
                    current ? "bg-ink text-white" : "bg-bubble text-grey"
                  )}
                >
                  {tab.count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <p className="ml-auto hidden text-sm text-grey wide:block">
        {DEMO_WARNING}
      </p>
      <div className="ml-auto wide:ml-0">
        <KeyButton
          hasKey={keyIsSaved}
          keyBoxHref={sampleId ? `/chat/${sampleId}?key` : "/new"}
        />
      </div>
    </header>
  );
}
