import { z } from "zod";
import { dayAndMonth } from "@/india-time";
import { phoneToCall } from "@/phone";
import { ticketNumber } from "@/ticket-number";
import { nextCallTimes } from "./call-times";
import type { Situation } from "./situation";

/**
 * What both prompts share that read the person's messages: the bot's, which also
 * writes to them, and the one that only reads along (read-along.ts).
 */

const needs = [
  "greeting",
  "small_talk",
  "program_question",
  "interested_in_program",
  "problem",
  "off_topic",
  "unclear",
] as const;

const wrongDetails = [
  "name",
  "email",
  "yearsOfExperience",
  "currentRole",
] as const;
export type WrongDetail = (typeof wrongDetails)[number];

const categories = ["Login", "Payment", "Recording", "Other"] as const;
export type Category = (typeof categories)[number];

/** Something the support team has to solve, as the LLM understood it. */
export type Issue = {
  /** A ticket number from this chat, "new", or "not_sure". */
  ticket: string;
  category: Category;
  summary: string;
  /** Without this, the bot asks about it once, and reading along makes no ticket. */
  saysWhatIsBroken: boolean;
};

/** What someone's messages tell us. Our code decides what to do with it. */
export type Facts = {
  needs: (typeof needs)[number][];
  issues: Issue[];
  /** The number or email they say they enrolled with. */
  enrolledWith: string | null;
  programs: string[];
  /** The program they want to join, not one they only ask about. */
  wantsProgram: string | null;
  details: {
    name: string | null;
    email: string | null;
    phone: string | null;
    yearsOfExperience: number | null;
    currentRole: string | null;
  };
  noLongerInterested: boolean;
  /** They asked not to be called or written to. "Maybe later" isn't that. */
  optsOut: boolean;
  callTime: string | null;
  /** A no or "maybe later" to a call or to joining. */
  declinesCall: boolean;
  /** A detail they say is wrong, without giving the right one. */
  wrongDetail: WrongDetail | null;
};

/**
 * The fields for these facts. Each one says what it means. How to behave is in
 * the instructions, and only there. The bot is asked about its own questions
 * and offers. Once someone on the team wrote too, and for whoever reads along,
 * it is about everyone's on our side.
 */
export function factFields(situation: Situation) {
  const isBotAlone =
    situation.mode === "reply" &&
    !situation.history.some(({ sender }) => sender === "team");
  const [our, us] = isBotAlone ? ["your", "you"] : ["our", "us"];
  const programNames = situation.programs.map((program) => program.name);
  const numbers = situation.tickets.map(({ id }) => ticketNumber(id));
  const given = (what: string) =>
    z.string().nullable().describe(`${what} Null if they didn't give it.`);
  return {
    needs: z
      .array(z.enum(needs))
      .describe(
        `Everything their new messages are about. problem is anything that belongs in issues, or a question or news about a ticket, except news that a closed one is solved: that is small_talk. small_talk is thanks, bye, no, maybe later, or an ok that isn't a yes to ${our} question. A detail they give counts under the need it serves, and the number or email they enrolled with under problem.`
      ),
    issues: z
      .array(
        z.object({
          ticket: z
            .enum(
              numbers.length > 0 ? ["new", "not_sure", ...numbers] : ["new"]
            )
            .describe(
              numbers.length > 0
                ? "The ticket in this chat about this same problem, open or closed. new if none is: the recording of another class is another problem. not_sure if you can't tell."
                : "Always new: there are no tickets in this chat yet."
            ),
          category: z.enum(categories),
          summary: z
            .string()
            .refine((text) => text.trim() !== "", "The summary is blank")
            .describe(
              "One short English sentence for the support team: what is broken or needed, with the facts that help to solve it, and dates written out, like 15 Dec for 'yesterday' or 'around 9 Dec' for 'last week'. Only facts that they or their ticket give. If it has a ticket, keep the facts from there, and add their new facts."
            ),
          saysWhatIsBroken: z
            .boolean()
            .describe(
              "True if they or their ticket say what is broken or needed, such as 'can't log in', 'payment failed', 'I want a refund' or 'when is my next class'. False for only 'it's not working' or 'I want to talk to a person', if no ticket of theirs explains it."
            ),
        })
      )
      .describe(
        "What their new messages themselves bring to the support team, one for each separate thing: something broken, a request such as a refund or a certificate, a question about their own cohort such as the date of the next class, a wish to talk to a person (unless it is about joining or about a ticket in this chat), or a new fact about a ticket in this chat: for an open one, more detail or that it is solved; for a closed one, that they say or clearly mean it still isn't solved or is broken again. News that a closed one is solved, or thanks for it, never belongs here. Empty if they bring none of these. Not one of these: thanks, a question about a ticket, a complaint about how long one takes, a question about how refunds or certificates work, details for a call, or the number or email they enrolled with."
      ),
    enrolledWith: given(
      "The phone number or email they say they enrolled or paid with. If they say it was the number they write from, their phone."
    ),
    programs: z
      .array(z.enum(programNames))
      .describe(
        `The programs that their new messages name or ask about, or say yes to joining${situation.mode === "reply" ? ", and one that you suggest to them now" : ""}. Empty if none, or if they only ask which programs there are.`
      ),
    wantsProgram: z
      .enum(programNames)
      .nullable()
      .describe(
        `The program that their new messages say they want to join, or want a call about before they join, also when they ask how to join it, say yes to a call, or answer ${our} question about a call with a detail such as their name. Null if they only ask about it, only name it without ${us} asking which one they want, name several, ask for someone else, want a call about a problem, or want to get into a class they say they enrolled in or paid for.`
      ),
    details: z
      .object({
        name: given("Their own name."),
        email: given(
          "Their own email, exactly as they wrote it, even if it looks wrong."
        ),
        phone: given(
          "Their own phone number, exactly as they wrote it, even if it looks wrong."
        ),
        yearsOfExperience: z
          .number()
          .nullable()
          .describe("A fresher or student has 0. Null if they didn't say."),
        currentRole: given(
          "Their job, or what they are instead, such as 'Student', 'Final-year student' or 'Fresher'."
        ),
      })
      .describe(
        "What their new messages tell about themselves, never about someone else they write for. The email and phone are ones to contact them on, not ones they only enrolled or paid with."
      ),
    noLongerInterested: z
      .boolean()
      .describe(
        "True if they now say they don't want to join, or don't want a call. False if they only put it off, such as 'not now' or 'maybe later', change the program, want to be contacted another way, such as by email, or say no to a question about something else."
      ),
    optsOut: z
      .boolean()
      .describe(
        `True if they ask not to be called or contacted, or if the team already has their details and they no longer want its call. False for 'maybe later', a no to ${our} offer of a call, or a change of program.`
      ),
    callTime: given(
      `When they want to be called, with a real date. "${nextCallTimes(situation.now).join('" or "')}" if they choose one of these. Else in the same style, like "Fri 18 Dec, 3 PM" or "Any time".`
    ),
    declinesCall: z
      .boolean()
      .describe(
        "True if they say no, 'not now' or 'maybe later' to a call, to joining, or to giving their details for it."
      ),
    wrongDetail: z
      .enum(wrongDetails)
      .nullable()
      .describe(
        "A detail of theirs that they say is wrong, without giving the right one in their new messages. Null if they say none is wrong, or give the right one."
      ),
  };
}

/** What we know about the person, for the end of the instructions. */
export function aboutThePerson(situation: Situation) {
  const { person, programs, programId, callTime, leads } = situation;
  const { tickets } = situation;
  const nameOf = (id: number | null) =>
    programs.find((program) => program.id === id)?.name;
  const enrolment = person.enrolledProgramId
    ? `${nameOf(person.enrolledProgramId)}, Cohort ${person.cohort}`
    : "nothing";
  const details = {
    name: person.name,
    email: person.email,
    "years of experience": person.yearsOfExperience,
    "current role": person.currentRole,
  };
  const known = Object.entries(details).filter(([, value]) => value !== null);
  const missing = Object.entries(details).filter(([, value]) => value === null);

  const list = (of: typeof tickets) =>
    of
      .map(
        ({ id, category, summary, closedAt }) =>
          `\n- ${ticketNumber(id)} (${category}, ${closedAt ? `closed on ${dayAndMonth(closedAt)}` : "open"}): ${summary}`
      )
      .join("") || " none";

  return `# The person
Their phone: ${phoneToCall(person)}
${known.map(([what, value]) => `Their ${what}: ${value}\n`).join("")}Details still missing for a call: ${missing.map(([what]) => what).join(", ") || "none"}
Program they want to join: ${nameOf(programId) ?? "not said yet"}
The team already has their details for: ${leads.map((lead) => nameOf(lead.programId)).join(", ") || "no program"}
Time they asked to be called: ${callTime ?? "none"}
Enrolled in: ${enrolment}
Tickets in this chat:${list(tickets)}`;
}

/** The team wrote, and they haven't answered yet. Null otherwise. */
export function answersNudge({
  answeringNudge,
  lastProgramId,
  programs,
}: Situation) {
  const program = programs.find(({ id }) => id === lastProgramId);
  if (!answeringNudge || !program) return null;
  return `Our team wrote to them about ${program.name}. If their new messages answer that, a yes means they want to join it, and a plain no, such as "no, thanks", means noLongerInterested, not optsOut.`;
}
