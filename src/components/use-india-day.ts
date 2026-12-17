"use client";

import { useEffect, useState } from "react";
import { untilNextDay } from "@/india-time";

/**
 * Today's date in India, which changes at midnight there, so "Today" and
 * "Yesterday" move on in a chat left open. A timer can fire late in a tab
 * that was hidden or asleep, so coming back to the tab checks again.
 */
export function useIndiaDay() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const check = () => setNow(new Date());
    const timer = setTimeout(check, untilNextDay(now) + 1_000);
    const onShow = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [now]);
  return now;
}
