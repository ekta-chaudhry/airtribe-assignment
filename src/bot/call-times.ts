/** When the team calls people each day, in India. */
const SLOTS = [
  { from: 11, to: 13, hours: "11 AM–1 PM" },
  { from: 13, to: 18, hours: "1–6 PM" },
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  ...["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
  ...["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
];

const HOUR = 60 * 60 * 1_000;
/** India is 5.5 hours ahead all year, so its clock can be read as if UTC. */
const inIndia = (time: Date) => new Date(time.getTime() + 5.5 * HOUR);

const dayLabel = (day: Date) =>
  `${DAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;

/** The slots of one day, with real dates: "tomorrow" is wrong a day later. */
function slotsOn(now: Date, daysFromNow: number) {
  const clock = inIndia(now);
  const day = new Date(clock);
  day.setUTCHours(daysFromNow * 24, 0, 0, 0);
  return SLOTS.map(({ from, to, hours }) => ({
    label: `${dayLabel(day)}, ${hours}`,
    said: `${daysFromNow === 0 ? "today" : "tomorrow"} ${hours}`,
    hasStarted: clock.getTime() >= day.getTime() + from * HOUR,
    isOver: clock.getTime() >= day.getTime() + to * HOUR,
  }));
}

const nextSlots = (now: Date) =>
  [0, 1]
    .flatMap((days) => slotsOn(now, days))
    .filter((slot) => !slot.hasStarted)
    .slice(0, 2);

/** The next two slots that haven't started, such as "Thu 17 Dec, 1–6 PM". */
export const nextCallTimes = (now: Date) =>
  nextSlots(now).map((slot) => slot.label);

/** The same two as people say them: "today 1–6 PM or tomorrow 11 AM–1 PM". */
export const sayCallTimes = (now: Date) =>
  nextSlots(now)
    .map((slot) => slot.said)
    .join(" or ");

/** Whether this is one of our slots, offered in the last month, and now over. */
export function hasPassed(callTime: string, now: Date): boolean {
  return Array.from({ length: 31 }, (_, days) => slotsOn(now, -days))
    .flat()
    .some((slot) => slot.label === callTime && slot.isOver);
}

/** Such as "Wed 16 Dec, 16:05", so the LLM knows what "tomorrow" means. */
export const timeInIndia = (now: Date) =>
  `${dayLabel(inIndia(now))}, ${inIndia(now).toISOString().slice(11, 16)}`;
