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
import { TicketButton } from "@/components/ticket-button";
import { TopBar } from "@/components/top-bar";
import { cn } from "@/components/ui/cn";
import { groupTickets } from "@/components/words";
import { listTickets, TICKETS_LIMIT } from "@/db/tickets";
import { dayAndMonth } from "@/india-time";
import { formatPhone } from "@/phone";

// Read the database on every visit, so the list is never out of date.
export const dynamic = "force-dynamic";

type Ticket = Awaited<ReturnType<typeof listTickets>>[number];

const count = (tickets: Ticket[]) =>
  `${tickets.length} ${tickets.length === 1 ? "ticket" : "tickets"}`;

export default async function Tickets() {
  const tickets = await listTickets();
  const open = tickets.filter(({ closedAt }) => closedAt === null);
  // The latest closed first.
  const closed = tickets
    .filter(({ closedAt }) => closedAt !== null)
    .sort((a, b) => b.closedAt!.getTime() - a.closedAt!.getTime());

  return (
    <>
      <TopBar page="tickets" />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-6 split:px-8 split:py-10">
          <PageTitle>Tickets</PageTitle>
          {tickets.length === 0 ? <Empty /> : null}
          {tickets.length > 0 && open.length === 0 ? (
            <p className="mb-8 text-grey">
              No open tickets. The closed ones are below.
            </p>
          ) : null}
          {groupTickets(open).map((group) => (
            <Group
              key={group.category}
              icon={CATEGORY_ICONS[group.category]}
              title={group.category}
              sub={count(group.tickets)}
            >
              {group.tickets.map((ticket) => (
                <TicketRow key={ticket.number} ticket={ticket} />
              ))}
            </Group>
          ))}
          {closed.length > 0 ? (
            <Group icon="done" title="Closed" sub={count(closed)}>
              {closed.map((ticket) => (
                <TicketRow key={ticket.number} ticket={ticket} />
              ))}
            </Group>
          ) : null}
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

/** One ticket. A closed one says its kind and when it was closed, as its group doesn't. */
function TicketRow({ ticket }: { ticket: Ticket }) {
  const phone = (
    <a href={`tel:${ticket.phone}`} className={aboveLink}>
      {formatPhone(ticket.phone)}
    </a>
  );
  const isClosed = ticket.closedAt !== null;
  return (
    <li className={cn(rowClass, "min-h-[91px] split:items-start")}>
      <span className="flex gap-3 split:flex-1">
        <span className="flex shrink-0 flex-col items-start gap-1">
          <span className="rounded-control bg-plum-tint px-2 py-1 text-[15px] font-bold text-plum">
            {ticket.number}
          </span>
          {!isClosed && ticket.reopenedAt ? (
            <span className="rounded-control border border-ink px-1.5 text-[13px] leading-5 font-semibold">
              Reopened
            </span>
          ) : null}
        </span>
        <span className="flex flex-col">
          <Link
            href={`/chat/${ticket.conversationId}?m=${ticket.messageId}`}
            className={cn("text-[17px] font-semibold", stretchedLink)}
          >
            <span className="sr-only">
              Open the chat for ticket {ticket.number}:{" "}
            </span>
            {ticket.summary}
          </Link>
          {isClosed ? (
            <span className="text-[15px] text-grey">
              {ticket.category} · Closed {dayAndMonth(ticket.closedAt!)}
            </span>
          ) : null}
        </span>
      </span>
      <span className="flex flex-col text-[15px] split:w-44 min-w-0">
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
      <span className="flex flex-col items-start gap-2 text-[15px] split:w-44 min-w-0">
        <span className="flex flex-col">
          {ticket.wasEnrolled ? (
            <>
              <span>{ticket.program}</span>
              <span className="text-grey">Cohort {ticket.cohort}</span>
            </>
          ) : (
            <>
              <span>Enrollment not found</span>
              {ticket.enrolledWith ? (
                <span className="text-grey">
                  Says they used {ticket.enrolledWith}
                </span>
              ) : null}
            </>
          )}
        </span>
        <TicketButton id={ticket.id} number={ticket.number} closed={isClosed} />
      </span>
      <Chevron />
    </li>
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
