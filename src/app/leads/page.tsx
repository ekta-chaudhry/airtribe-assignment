import Link from "next/link";
import {
  aboveLink,
  Chevron,
  Group,
  PageTitle,
  rowClass,
  stretchedLink,
} from "@/components/grouped-list";
import { GroupIcon } from "@/components/icons";
import { TopBar } from "@/components/top-bar";
import { cn } from "@/components/ui/cn";
import { NudgeButton, type NudgeState } from "@/components/nudge-button";
import { groupLeads, missingInWords } from "@/components/words";
import {
  LEADS_LIMIT,
  listAskedAboutProgram,
  listLeads,
  listUnfinished,
} from "@/db/leads";
import { NUDGE_BLOCKED, nudgesFor, type NudgeTarget } from "@/db/nudges";
import { formatPhone } from "@/phone";

// Read the database on every visit, so the list is never out of date.
export const dynamic = "force-dynamic";

const initials = (name: string | null) =>
  name
    ? name
        .split(/\s+/)
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "?";

const chatAt = (conversationId: number, messageId: string | null) =>
  messageId
    ? `/chat/${conversationId}?m=${messageId}`
    : `/chat/${conversationId}`;

/** What each row's Nudge button shows, in the order of the rows. */
const nudgeStates = async (targets: NudgeTarget[]): Promise<NudgeState[]> =>
  (await nudgesFor(targets)).map((found) =>
    found?.ok
      ? found
      : { ok: false, reason: NUDGE_BLOCKED[found?.reason ?? "no_program"] }
  );

export default async function Leads() {
  const [leads, unfinished, asked] = await Promise.all([
    listLeads(),
    listUnfinished(),
    listAskedAboutProgram(),
  ]);
  const groups = groupLeads(leads);
  // An Unfinished row is about its own program, the rest about the last one.
  const [unfinishedNudges, askedNudges] = await Promise.all([
    nudgeStates(
      unfinished.map(({ contactId, programId }) => ({ contactId, programId }))
    ),
    nudgeStates(asked.map(({ contactId }) => ({ contactId }))),
  ]);

  return (
    <>
      <TopBar page="leads" />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-6 split:px-8 split:py-10">
          <PageTitle>Leads</PageTitle>
          {leads.length + unfinished.length + asked.length === 0 ? (
            <Empty />
          ) : null}
          {groups.map((group) => (
            <Group
              key={group.callTime ?? "no time"}
              icon={group.callTime ? "calendar" : "phone"}
              title={group.callTime ?? "Ready to call"}
              sub={group.callTime ? "They picked this time" : "No time picked"}
            >
              {group.leads.map((lead) => (
                <li key={lead.id} className={rowClass}>
                  <span className="flex items-center gap-3 split:w-72 split:shrink-0">
                    <Initials name={lead.name} />
                    <span className="min-w-0">
                      <Link
                        href={chatAt(lead.conversationId, lead.messageId)}
                        className={cn(
                          "block text-[17px] font-semibold",
                          stretchedLink
                        )}
                      >
                        {lead.name}
                      </Link>
                      <span className="block text-[15px] text-grey">
                        {lead.currentRole}, {lead.yearsOfExperience}{" "}
                        {lead.yearsOfExperience === 1 ? "year" : "years"}
                      </span>
                    </span>
                  </span>
                  <span className="text-[15px] split:w-48 split:shrink-0">
                    {lead.program}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col text-[15px]">
                    {lead.optedOutAt ? (
                      <span className="text-red">Asked not to be called</span>
                    ) : (
                      <a href={`tel:${lead.phone}`} className={aboveLink}>
                        {formatPhone(lead.phone)}
                      </a>
                    )}
                    <a
                      href={`mailto:${lead.email}`}
                      className={cn(aboveLink, "truncate text-grey")}
                    >
                      {lead.email}
                    </a>
                  </span>
                  <Chevron />
                </li>
              ))}
            </Group>
          ))}
          {leads.length === LEADS_LIMIT ? (
            <p className="mb-8 text-grey">
              Showing the latest {LEADS_LIMIT} leads.
            </p>
          ) : null}
          {unfinished.length ? (
            <Group icon="half" title="Unfinished" sub="Details missing">
              {unfinished.map((person, index) => (
                <li
                  key={`${person.conversationId}-${person.program}`}
                  className={rowClass}
                >
                  <span className="flex items-center gap-3 split:w-72 split:shrink-0">
                    <Ring
                      given={6 - person.missing.length}
                      name={person.name}
                    />
                    <span className="min-w-0">
                      <Link
                        href={chatAt(person.conversationId, person.messageId)}
                        className={cn(
                          "block text-[17px] font-semibold",
                          stretchedLink
                        )}
                      >
                        {person.name ?? "No name given"}
                      </Link>
                      <a
                        href={`tel:${person.phone}`}
                        className={cn(aboveLink, "text-[15px] text-grey")}
                      >
                        {formatPhone(person.phone)}
                      </a>
                    </span>
                  </span>
                  <span className="text-[15px] split:w-48 split:shrink-0">
                    {person.program}
                  </span>
                  <span className="flex-1 text-[15px]">
                    {missingInWords(person.missing)}
                  </span>
                  <NudgeButton
                    contactId={person.contactId}
                    programId={person.programId}
                    who={person.name ?? formatPhone(person.phone)}
                    nudge={unfinishedNudges[index]}
                  />
                  <Chevron />
                </li>
              ))}
            </Group>
          ) : null}
          {asked.length ? (
            <Group
              icon="chat"
              title="Asked about a program"
              sub="Haven't asked to join"
            >
              {asked.map((person, index) => (
                <li key={person.contactId} className={rowClass}>
                  <span className="flex items-center gap-3 split:w-72 split:shrink-0">
                    <Initials name={person.name} />
                    <span className="min-w-0">
                      <Link
                        href={chatAt(person.conversationId, person.messageId)}
                        className={cn(
                          "block text-[17px] font-semibold",
                          stretchedLink
                        )}
                      >
                        {person.name ?? "No name given"}
                      </Link>
                      <a
                        href={`tel:${person.phone}`}
                        className={cn(aboveLink, "text-[15px] text-grey")}
                      >
                        {formatPhone(person.phone)}
                      </a>
                    </span>
                  </span>
                  <span className="flex-1 text-[15px]">{person.program}</span>
                  <NudgeButton
                    contactId={person.contactId}
                    programId={null}
                    who={person.name ?? formatPhone(person.phone)}
                    nudge={askedNudges[index]}
                  />
                  <Chevron />
                </li>
              ))}
            </Group>
          ) : null}
        </div>
      </main>
    </>
  );
}

function Initials({ name }: { name: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-plum-tint text-[15px] font-bold text-plum"
    >
      {initials(name)}
    </span>
  );
}

/** A ring for how many of the six details we have. */
function Ring({ given, name }: { given: number; name: string | null }) {
  return (
    <span
      role="img"
      aria-label={`${given} of 6 details`}
      className="flex size-11 shrink-0 items-center justify-center rounded-full"
      style={{
        background: `conic-gradient(var(--color-plum) ${(given / 6) * 360}deg, var(--color-line) 0)`,
      }}
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-white text-[14px] font-bold text-plum">
        {initials(name)}
      </span>
    </span>
  );
}

function Empty() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-bubble border border-line p-6">
      <GroupIcon name="phone" />
      <h2 className="text-[17px] font-bold">No leads yet</h2>
      <p className="text-grey">
        When someone gives all six details, they show up here, ready to call.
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
