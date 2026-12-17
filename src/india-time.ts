/**
 * Dates and times in India, for everyone, written out by hand. Intl would give
 * the server and the browser different text, such as a different space before
 * "pm", and the page would no longer match what the server sent.
 */

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS = [
  ...["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
  ...["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
];

export const HOUR = 60 * 60 * 1_000;
const DAY = 24 * HOUR;

/** A date, or the same as text, as a chat fetched again as JSON has it. */
type When = Date | string;

/** India is 5.5 hours ahead all year, so its clock can be read as if UTC. */
export const inIndia = (time: When) =>
  new Date(new Date(time).getTime() + 5.5 * HOUR);

/** The day in India, as a number that goes up by one each midnight. */
const dayNumber = (time: When) => Math.floor(inIndia(time).getTime() / DAY);

/** How long until the next midnight in India, in milliseconds. */
export const untilNextDay = (now: When) => DAY - (inIndia(now).getTime() % DAY);

/** Such as "2:45 pm". */
export function clockTime(time: When) {
  const clock = inIndia(time);
  const hours = clock.getUTCHours();
  const minutes = String(clock.getUTCMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "am" : "pm"}`;
}

/** Such as "17 Dec". */
export function dayAndMonth(time: When) {
  const clock = inIndia(time);
  return `${clock.getUTCDate()} ${MONTHS[clock.getUTCMonth()]}`;
}

/** "Today", "Yesterday", or such as "Tue, 15 Dec", with the year if it isn't this one. */
export function chatDay(time: When, now: When) {
  const daysAgo = dayNumber(now) - dayNumber(time);
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  const clock = inIndia(time);
  const year = clock.getUTCFullYear();
  return `${DAYS[clock.getUTCDay()]}, ${dayAndMonth(time)}${
    year === inIndia(now).getUTCFullYear() ? "" : ` ${year}`
  }`;
}

/** Whether a message is the first of its day in India: the one before it is from another day, or there is none. */
export const startsADay = (before: When | undefined, time: When) =>
  before === undefined || dayNumber(before) !== dayNumber(time);
