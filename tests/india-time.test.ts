import { describe, expect, it } from "vitest";
import {
  chatDay,
  clockTime,
  dayAndMonth,
  HOUR,
  startsADay,
  untilNextDay,
} from "@/india-time";

// 17 Dec 2026, 3:05 pm in India.
const now = new Date("2026-12-17T09:35:00Z");

describe("the time on a message, in India for everyone", () => {
  it("is on a 12-hour clock, with am or pm", () => {
    expect(clockTime(new Date("2026-12-17T09:15:00Z"))).toBe("2:45 pm");
    expect(clockTime(new Date("2026-12-16T18:35:00Z"))).toBe("12:05 am");
    expect(clockTime(new Date("2026-12-17T06:30:00Z"))).toBe("12:00 pm");
    expect(clockTime(new Date("2026-12-17T03:00:00Z"))).toBe("8:30 am");
  });

  it("reads a date sent as text, as a chat fetched again has it", () => {
    expect(clockTime("2026-12-17T09:15:00.000Z")).toBe("2:45 pm");
  });
});

describe("the day above a day's first message", () => {
  it("says Today and Yesterday by the day in India", () => {
    expect(chatDay(new Date("2026-12-16T18:31:00Z"), now)).toBe("Today");
    expect(chatDay(new Date("2026-12-16T18:29:00Z"), now)).toBe("Yesterday");
    expect(chatDay(new Date("2026-12-15T18:30:00Z"), now)).toBe("Yesterday");
  });

  it("gives an older day's weekday and date, and the year if it isn't this one", () => {
    expect(chatDay(new Date("2026-12-15T09:00:00Z"), now)).toBe("Tue, 15 Dec");
    expect(chatDay(new Date("2025-12-15T09:00:00Z"), now)).toBe(
      "Mon, 15 Dec 2025"
    );
  });

  it("goes above the first message and each one sent on a new day in India", () => {
    const sent = [
      "2026-12-16T10:00:00Z",
      "2026-12-16T18:29:00Z",
      "2026-12-16T18:31:00Z",
      "2026-12-17T09:00:00Z",
    ];
    expect(sent.map((at, i) => startsADay(sent[i - 1], at))).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });
});

it("writes a day as its date and month, such as for a closed ticket", () => {
  expect(dayAndMonth(new Date("2026-12-16T19:00:00Z"))).toBe("17 Dec");
});

describe("untilNextDay", () => {
  it("counts down to the next midnight in India", () => {
    // 23:59 in India is 18:29 UTC.
    expect(untilNextDay(new Date("2026-12-17T18:29:00Z"))).toBe(60_000);
  });

  it("waits a whole day from midnight itself", () => {
    // Midnight in India is 18:30 UTC the day before.
    expect(untilNextDay(new Date("2026-12-17T18:30:00Z"))).toBe(24 * HOUR);
  });
});
