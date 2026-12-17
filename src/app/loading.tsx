/** Shown while a page reads the database. */
export default function Loading() {
  return (
    <div
      role="status"
      className="flex flex-1 items-center justify-center gap-1 text-grey"
    >
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          aria-hidden="true"
          className="dot size-2 rounded-full bg-grey"
          style={{ animationDelay: `${dot * 0.2}s` }}
        />
      ))}
      <span className="sr-only">Loading</span>
    </div>
  );
}
