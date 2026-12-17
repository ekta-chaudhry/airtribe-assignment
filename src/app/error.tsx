"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Shown when a page can't be drawn, such as when the database is down. */
export default function PageError({ retry }: { retry: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-[22px] font-bold">This page didn&apos;t load</h1>
      <p role="alert" className="text-grey">
        Something went wrong on our side, or you&apos;re offline. Your chats are
        saved.
      </p>
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Button variant="outline" asChild>
          <Link href="/">Go to Chats</Link>
        </Button>
      </div>
    </main>
  );
}
