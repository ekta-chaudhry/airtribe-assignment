import Link from "next/link";
import {
  aboveLink,
  Chevron,
  Group,
  PageTitle,
  rowClass,
  stretchedLink,
} from "@/components/grouped-list";
import { CATEGORY_ICONS, GroupIcon } from "@/components/icons";
import { TopBar } from "@/components/top-bar";
import { cn } from "@/components/ui/cn";
import { groupTickets } from "@/components/words";
import { listTickets, TICKETS_LIMIT } from "@/db/tickets";
import { formatPhone } from "@/phone";

// Read the database on every visit, so the list is never out of date.
export const dynamic = "force-dynamic";

export default async function Tickets() {
  const tickets = await listTickets();

  return (
    <>
      <TopBar page="tickets" />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-6 split:px-8 split:py-10">
          <PageTitle>Tickets</PageTitle>
          {tickets.length === 0 ? <Empty /> : null}
          {groupTickets(tickets).map((group) => (
            <Group
              key={group.category}
              icon={CATEGORY_ICONS[group.category]}
              title={group.category}
              sub={`${group.tickets.length} ${group.tickets.length === 1 ? "ticket" : "tickets"}`}
            >
              {group.tickets.map((ticket) => {
                const phone = (
                  <a href={`tel:${ticket.phone}`} className={aboveLink}>
                    {formatPhone(ticket.phone)}
                  </a>
                );
                return (
                  <li
                    key={ticket.number}
                    className={cn(rowClass, "min-h-[91px] split:items-start")}
                  >
                    <span className="flex gap-3 split:flex-1">
                      <span className="h-fit shrink-0 rounded-control bg-plum-tint px-2 py-1 text-[15px] font-bold text-plum">
                        {ticket.number}
                      </span>
                      <Link
                        href={`/chat/${ticket.conversationId}?m=${ticket.messageId}`}
                        className={cn(
                          "text-[17px] font-semibold",
                          stretchedLink
                        )}
                      >
                        <span className="sr-only">
                          Open the chat for ticket {ticket.number}:{" "}
                        </span>
                        {ticket.summary}
                      </Link>
                    </span>
                    <span className="flex flex-col text-[15px] split:w-44 split:shrink-0">
                      {ticket.name ? (
                        <>
                          <span>{ticket.name}</span>
                          <span className="text-grey">{phone}</span>
                        </>
                      ) : (
                        <>
                          {phone}
                          <span className="text-grey">No name given</span>
                        </>
                      )}
                    </span>
                    <span className="flex flex-col text-[15px] split:w-48 split:shrink-0">
                      {ticket.wasEnrolled ? (
                        <>
                          <span>{ticket.program}</span>
                          <span className="text-grey">
                            Cohort {ticket.cohort}
                          </span>
                        </>
                      ) : (
                        <>
                          <span>Enrollment not found</span>
                          {ticket.enrolledWith ? (
                            <span className="break-words text-grey">
                              Says they used {ticket.enrolledWith}
                            </span>
                          ) : null}
                        </>
                      )}
                    </span>
                    <Chevron />
                  </li>
                );
              })}
            </Group>
          ))}
          {tickets.length === TICKETS_LIMIT ? (
            <p className="text-grey">
              Showing the latest {TICKETS_LIMIT} tickets.
            </p>
          ) : null}
        </div>
      </main>
    </>
  );
}

function Empty() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-bubble border border-line p-6">
      <GroupIcon name="chat" />
      <h2 className="text-[17px] font-bold">No tickets yet</h2>
      <p className="text-grey">
        When a learner reports a problem, the bot creates a ticket and it shows
        up here.
      </p>
      <Link
        href="/new"
        className="inline-flex min-h-10 items-center rounded-control bg-ink px-4 font-semibold text-white"
      >
        New chat
      </Link>
    </div>
  );
}
