import type { ReactNode } from "react";
import { GroupIcon, type IconName } from "./icons";

/**
 * One group of rows on Leads, Tickets and New chat. The group sits in the left
 * margin and stays in view while its rows scroll; on a phone it sits above.
 */
export function Group({
  icon,
  title,
  sub,
  children,
}: {
  icon: IconName;
  title: string;
  sub: string;
  children: ReactNode;
}) {
  return (
    <section className="mb-8 flex flex-col gap-3 split:flex-row split:gap-6">
      <div className="flex items-center gap-3 self-start split:sticky split:top-4 split:w-56 split:shrink-0">
        <GroupIcon name={icon} />
        <div>
          <h2 className="text-[17px] leading-tight font-bold">{title}</h2>
          <p className="text-sm text-grey">{sub}</p>
        </div>
      </div>
      <ul className="min-w-0 flex-1 overflow-hidden rounded-bubble border border-line">
        {children}
      </ul>
    </section>
  );
}

/** A row. Its main link is stretched over it, so the whole row opens it. */
export const rowClass =
  "relative flex min-h-[76px] flex-col gap-1 border-b border-line px-4 py-3 last:border-b-0 hover:bg-bubble/60 split:flex-row split:items-center split:gap-4";

/** Put on the row's main link: it covers the row. */
export const stretchedLink =
  "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ink focus-visible:after:-outline-offset-2";

/** Put on other links in a row, such as a phone number, so they sit above it. */
export const aboveLink = "relative z-10 underline-offset-4 hover:underline";

export function Chevron() {
  return (
    <svg
      width="8"
      height="13"
      viewBox="0 0 10 16"
      aria-hidden="true"
      className="hidden shrink-0 text-control split:block"
    >
      <path
        d="m2 2 6 6-6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="mb-6 text-[28px] font-bold tracking-tight split:mb-8 split:text-[34px]">
      {children}
    </h1>
  );
}
