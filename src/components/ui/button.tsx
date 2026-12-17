import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

// From shadcn/ui, restyled to docs/design.md.
const buttonVariants = cva(
  "inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control px-4 text-[15px] font-semibold whitespace-nowrap transition-colors duration-[120ms] aria-disabled:cursor-not-allowed",
  {
    variants: {
      variant: {
        primary:
          "bg-ink text-white hover:bg-ink/85 aria-disabled:bg-[#d9d9d6] aria-disabled:text-grey",
        outline:
          "border border-control bg-white text-ink hover:bg-bubble aria-disabled:text-grey",
        quiet: "text-ink underline underline-offset-4 hover:bg-bubble px-1",
      },
      size: {
        normal: "",
        small: "min-h-8 px-3 text-sm",
      },
    },
    defaultVariants: { variant: "primary", size: "normal" },
  }
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
