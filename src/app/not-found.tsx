import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-[22px] font-bold">This chat doesn&apos;t exist</h1>
      <p className="text-grey">
        The link may be wrong, or the chat was never started.
      </p>
      <Link
        href="/"
        className="inline-flex min-h-10 items-center rounded-control bg-ink px-4 font-semibold text-white"
      >
        Go to Chats
      </Link>
    </main>
  );
}
