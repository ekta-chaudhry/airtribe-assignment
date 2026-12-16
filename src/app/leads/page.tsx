import Link from "next/link";
import { LEADS_LIMIT, listLeads } from "@/db/leads";
import { formatPhone } from "@/phone";

// Read the database on every visit, so the list is never out of date.
export const dynamic = "force-dynamic";

export default async function Leads() {
  const leads = await listLeads();

  return (
    <main>
      <p>
        <Link href="/">All chats</Link>
      </p>
      <h1>Leads</h1>
      {leads.length === 0 ? (
        <p>
          No leads yet. One appears here once a visitor wants to join a program
          and has given every detail.
        </p>
      ) : null}
      {leads.length === LEADS_LIMIT ? (
        <p>Showing the latest {LEADS_LIMIT} leads.</p>
      ) : null}
      {leads.map((lead) => (
        <section key={lead.id}>
          <h2>
            {lead.name}, {lead.program}
          </h2>
          {lead.optedOutAt ? (
            <p>
              <strong>Asked not to be called</strong>
            </p>
          ) : null}
          <ul>
            <li>Email: {lead.email}</li>
            <li>Phone: {formatPhone(lead.phone)}</li>
            <li>Years of experience: {lead.yearsOfExperience}</li>
            <li>Current role: {lead.currentRole}</li>
            <li>Preferred call time: {lead.callTime ?? "no time chosen"}</li>
            <li>
              Completed by the message{" "}
              <Link
                href={`/chat/${lead.conversationId}#message-${lead.messageId}`}
              >
                “{lead.message}”
              </Link>
            </li>
          </ul>
        </section>
      ))}
    </main>
  );
}
