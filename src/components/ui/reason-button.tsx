"use client";

import { useId, useState, type ComponentProps } from "react";
import { Button } from "./button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/**
 * A button that can't be used yet stays focusable and says why, on hover, on
 * focus and on a tap. The reason is linked to it only while it can't be used.
 */
export function ReasonButton({
  reason,
  onClick,
  ...props
}: ComponentProps<typeof Button> & { reason: string | null }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  if (!reason) return <Button onClick={onClick} {...props} />;
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <Button
          {...props}
          aria-disabled="true"
          aria-describedby={id}
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
        />
      </TooltipTrigger>
      <TooltipContent id={id}>{reason}</TooltipContent>
    </Tooltip>
  );
}
