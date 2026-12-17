import type { ComponentProps } from "react";
import { cn } from "./cn";

// From shadcn/ui, restyled. At least 16 px, so phones don't zoom in.
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "min-h-10 w-full min-w-0 rounded-control border border-control bg-white px-3 text-base text-ink placeholder:text-grey",
        className
      )}
      {...props}
    />
  );
}
