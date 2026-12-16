import Link from "next/link";
import { listTickets, TICKETS_LIMIT } from "@/db/tickets";
import { formatPhone } from "@/phone";

// Read the database on every visit, so the list is never out of date.
export const dynamic = "force-dynamic";

export default async function Tickets() {
  const tickets = await listTickets();

  return (
    <main>
      <p>
        <Link href="/">All chats</Link>
      </p>
      <h1>Tickets</h1>
      {tickets.length === 0 ? (
        <p>
          No tickets yet. One appears here once someone reports a problem in a
          chat.
        </p>
      ) : null}
      {tickets.length === TICKETS_LIMIT ? (
        <p>Showing the latest {TICKETS_LIMIT} tickets.</p>
      ) : null}
      {tickets.map((ticket) => (
        <section key={ticket.number}>
          <h2>
            {ticket.number}, {ticket.category}: {ticket.summary}
          </h2>
          <ul>
            <li>
              From: {ticket.name ?? "Name unknown"}, {formatPhone(ticket.phone)}
            </li>
            <li>
              {ticket.wasEnrolled
                ? `Enrolled in ${ticket.program}, Cohort ${ticket.cohort}`
                : "Not enrolled"}
            </li>
            {ticket.enrolledWith ? (
              <li>
                Says they enrolled with: {ticket.enrolledWith} (not checked)
              </li>
            ) : null}
            <li>
              In their own words:
              <ul>
                {ticket.messages.map((message) => (
                  <li key={message.id}>
                    <Link
                      href={`/chat/${ticket.conversationId}#message-${message.id}`}
                    >
                      “{message.text}”
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          </ul>
        </section>
      ))}
    </main>
  );
}
