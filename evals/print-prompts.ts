import { z } from "zod";
import { programSummaries } from "../src/db/seed-data";
import type { AskLlm } from "../src/llm";
import type { Done } from "../src/bot/save";
import type { Situation } from "../src/bot/situation";
import { readAlong } from "../src/bot/read-along";
import { understand } from "../src/bot/understand";
import { writeReply } from "../src/bot/write-reply";

/**
 * Prints every prompt exactly as the LLM receives it, the form included, for a
 * few different situations. It makes no LLM call:
 *
 *   npx tsx evals/print-prompts.ts ["word in a situation's name" ...]
 */
const programs = programSummaries.map((program, i) => ({
  ...program,
  id: i + 1,
}));
const [productManagement, dataAnalytics, backendEngineering] = programs;

/** An LLM that prints what it is asked and never answers. */
const printer: AskLlm = {
  async fillIn({ purpose, messages, form }) {
    console.log(`\n--- ${purpose}: the messages`);
    for (const { role, content } of messages) {
      console.log(`[${role}]\n${content}\n`);
    }
    console.log(`--- ${purpose}: the form to fill in`);
    const schema = z.toJSONSchema(form, { target: "draft-7" });
    console.log(JSON.stringify(schema, null, 1));
    return { ok: false, reason: "unavailable" };
  },
};

/** The buttons the screen offered under a bot reply come third. */
type Line = ["contact" | "bot" | "team", string, string[]?];

function situation(
  chat: Line[],
  known: Partial<Omit<Situation, "person">>,
  person: Partial<Situation["person"]> = {}
): Situation {
  const now = new Date("2026-12-16T13:00:00Z");
  const history = chat.map(([sender, text, choices], i) => ({
    id: String(i),
    position: i,
    conversationId: 1,
    sender,
    text,
    choices: choices ?? null,
    decisionId: null,
    readBy: null,
    createdAt: now,
  }));
  return {
    conversationId: 1,
    now,
    programId: null,
    callTime: null,
    lastProgramId: null,
    asked: [],
    vagueIssue: null,
    nudgedAt: null,
    answeringNudge: false,
    programs,
    leads: [],
    tickets: [],
    history,
    mode: "reply" as const,
    newMessages: history.slice(-1),
    saidSince: [],
    isFirstReply: history.length === 1,
    ...known,
    person: {
      id: 1,
      phone: "+919800000001",
      preferredPhone: null,
      name: null,
      email: null,
      yearsOfExperience: null,
      currentRole: null,
      enrolledProgramId: null,
      cohort: null,
      optedOutAt: null,
      isSample: false,
      nudgeDeclinedAt: null,
      createdAt: new Date(),
      ...person,
    },
  };
}

/** While the team has the chat. The new messages start at the given line. */
function readingAlong(
  chat: Line[],
  newFrom: number,
  ...known: [Partial<Omit<Situation, "person">>, Partial<Situation["person"]>?]
): Situation {
  const all = situation(chat, ...known);
  return {
    ...all,
    mode: "read_along",
    newMessages: all.history
      .slice(newFrom)
      .filter(({ sender }) => sender === "contact"),
  };
}

/** A ticket about a payment that failed on the given day. */
const failedPayment = (day: string): Situation["tickets"][number] => ({
  id: 1012,
  messageId: "0",
  category: "Payment",
  summary: `Payment failed on ${day}.`,
  enrolledWith: null,
  closedAt: null,
  messageIds: ["0"],
});
/** The same, closed by the team on 16 Dec. */
const closedPayment = (day: string) => ({
  ...failedPayment(day),
  closedAt: new Date("2026-12-16T06:00:00Z"),
});
const rohan = {
  name: "Rohan Mehta",
  enrolledProgramId: dataAnalytics.id,
  cohort: 12,
};
const nothingDone: Done = {
  tickets: [],
  saved: [],
  rejected: [],
  missing: [],
  lead: null,
  corrected: [],
  saidNoToNudge: false,
  optedOut: null,
  callTime: null,
  asks: [],
  addsDetailsQuestion: false,
  asksToJoin: null,
};

const cases: {
  name: string;
  situation: Situation;
  /** What our code did, if that leads to a second call. */
  then?: { done: Done; answers: string | null };
}[] = [
  {
    name: "A new visitor asks about a program",
    situation: situation(
      [["contact", "hi, when does the next data analytics batch start?"]],
      {}
    ),
  },
  {
    name: "An enrolled learner with a problem and a question in one message",
    situation: situation(
      [["contact", "I can't log in, and is the product course live?"]],
      {},
      { name: "Rohan Mehta", enrolledProgramId: dataAnalytics.id, cohort: 12 }
    ),
    then: {
      answers:
        "The Product Management program has live online classes on Saturdays and Sundays. The team can confirm when the next batch starts.",
      done: {
        ...nothingDone,
        tickets: [
          { number: "T-1011", status: "created", summary: "Can't log in." },
        ],
        asks: ["call_offer"],
      },
    },
  },
  {
    name: "Thanks, after a ticket",
    situation: situation(
      [
        ["contact", "it's not working"],
        ["bot", "Sorry about that! What exactly isn't working?"],
        ["contact", "my payment failed yesterday"],
        [
          "bot",
          "I've created ticket T-1012. The support team will look into it.",
        ],
        ["contact", "ok thanks"],
      ],
      {
        tickets: [failedPayment("15 Dec")],
        asked: ["vague_issue", "enrolled_with"],
      }
    ),
  },
  {
    name: "Not enrolled, and answers what they enrolled with while joining",
    situation: situation(
      [
        ["contact", "my payment failed yesterday. also i want to join pm"],
        [
          "bot",
          "I've created ticket T-1012. Which phone number or email did you use to enroll or pay?",
        ],
        ["contact", "90000 00009"],
      ],
      {
        programId: productManagement.id,
        tickets: [failedPayment("15 Dec")],
        asked: ["enrolled_with"],
      }
    ),
    then: {
      answers: null,
      done: {
        ...nothingDone,
        tickets: [
          {
            number: "T-1012",
            status: "updated",
            summary: "Payment failed on 15 Dec.",
          },
        ],
        asksToJoin: {
          program: productManagement.name,
          details: ["name", "email"],
        },
      },
    },
  },
  {
    name: "Clicks a program button after asking how to join",
    situation: situation(
      [
        ["contact", "okay how can i join?"],
        [
          "bot",
          "Hi, I'm the program assistant. Our team calls the people who want to join. There isn't a sign-up page, form or link.",
          ["Product Management", "Data Analytics", "Backend Engineering"],
        ],
        ["contact", "Data Analytics"],
      ],
      {}
    ),
  },
  {
    name: "Gives only a name while joining",
    situation: situation(
      [
        ["contact", "I want to join data analytics"],
        [
          "bot",
          "Our team needs a few details before it calls you about the Data Analytics program. What's your name and email?",
        ],
        ["contact", "Vikram Singh"],
      ],
      { programId: dataAnalytics.id, lastProgramId: dataAnalytics.id }
    ),
  },
  {
    name: "Asks not to be called after the lead, and to be emailed instead",
    situation: situation(
      [
        ["contact", "any time is fine"],
        ["bot", "I've noted Any time as your preferred time for the call."],
        ["contact", "don't call me, just email me the details"],
      ],
      {
        programId: productManagement.id,
        lastProgramId: productManagement.id,
        callTime: "Any time",
        leads: [
          {
            id: 7,
            programId: productManagement.id,
            callTime: "Any time",
            messageId: "x",
          },
        ],
      },
      {
        name: "Farah Ali",
        email: "farah.ali@example.com",
        yearsOfExperience: 2,
        currentRole: "Designer",
      }
    ),
    then: { answers: null, done: { ...nothingDone, optedOut: "now" } },
  },
  {
    name: "A blank draft, and nothing for our code to state",
    situation: situation(
      [
        ["contact", "hi"],
        [
          "bot",
          "Hi! I'm the program assistant. I can tell you about our programs, or help if something is wrong with yours. What brings you here?",
        ],
        ["contact", "I enrolled with sana.sheikh@example.com"],
      ],
      {}
    ),
    then: { answers: null, done: nothingDone },
  },
  {
    name: "Ignored the question about a call, and has no more questions",
    situation: situation(
      [
        ["contact", "how long is data analytics?"],
        [
          "bot",
          "Hi! I'm the program assistant. Data Analytics is 3 months long. If you'd like our team to call you about it, what's your name and email?",
        ],
        ["contact", "is it live?"],
        ["bot", "Yes, live online on Saturdays and Sundays."],
        ["contact", "ok"],
      ],
      { asked: ["call_offer"], lastProgramId: dataAnalytics.id }
    ),
  },
  {
    name: "The last details for a lead",
    situation: situation(
      [
        ["contact", "yes please, call me about data analytics"],
        [
          "bot",
          "Sure! What's your current role, and how many years of experience do you have?",
        ],
        ["contact", "accountant, 3 years"],
      ],
      { programId: dataAnalytics.id, asked: ["call_offer"] },
      { name: "Meera Iyer", email: "meera.iyer@example.com" }
    ),
    then: {
      answers: null,
      done: {
        ...nothingDone,
        lead: {
          status: "created",
          program: dataAnalytics.name,
          name: "Meera Iyer",
          email: "meera.iyer@example.com",
          phone: "+91 98000 00001",
          yearsOfExperience: 3,
          currentRole: "Accountant",
          callTime: null,
        },
      },
    },
  },
  {
    name: "Corrects an email after the lead, and asks for someone else",
    situation: situation(
      [
        ["contact", "accountant, 3 years"],
        ["bot", "The team will call you about Data Analytics."],
        [
          "contact",
          "my email is meera.i@example.com. my brother wants to join too",
        ],
      ],
      {
        programId: dataAnalytics.id,
        leads: [
          {
            id: 1,
            programId: dataAnalytics.id,
            callTime: null,
            messageId: "0",
          },
        ],
        asked: ["call_offer"],
      },
      {
        name: "Meera Iyer",
        email: "meera.iyer@example.com",
        yearsOfExperience: 3,
        currentRole: "Accountant",
      }
    ),
    then: {
      answers: null,
      done: {
        ...nothingDone,
        saved: ["email"],
        corrected: [{ detail: "email", value: "meera.i@example.com" }],
      },
    },
  },
  {
    name: "Answers a nudge from the team with a yes",
    situation: situation(
      [
        [
          "team",
          "Hi Karthik, you asked us about Backend Engineering earlier. Are you still interested? I can help you get started and set up a call with our team. If not, just say so and we won't message you again.",
          ["Yes, I'm interested", "Maybe later", "No, thanks"],
        ],
        ["contact", "Yes, I'm interested"],
      ],
      {
        nudgedAt: new Date(),
        answeringNudge: true,
        lastProgramId: backendEngineering.id,
        isFirstReply: false,
      },
      { name: "Karthik Rao", email: "karthik.rao@example.com" }
    ),
  },
  {
    name: "Answers a nudge from the team with a problem",
    situation: situation(
      [
        [
          "team",
          "Hi, you asked us about Product Management earlier. Are you still interested? I can help you get started and set up a call with our team. If not, just say so and we won't message you again.",
        ],
        ["contact", "not now. but I paid the fee last week and got no receipt"],
      ],
      {
        nudgedAt: new Date(),
        answeringNudge: true,
        lastProgramId: productManagement.id,
        isFirstReply: false,
      }
    ),
  },
  {
    name: "An upset learner comes back, asks about a ticket and for a person",
    situation: situation(
      [
        [
          "contact",
          "3 days and nothing!! what about my ticket? get me a human",
        ],
      ],
      { tickets: [failedPayment("13 Dec")], isFirstReply: false },
      {
        name: "Rohan Mehta",
        enrolledProgramId: dataAnalytics.id,
        cohort: 12,
        optedOutAt: new Date(),
      }
    ),
  },
  {
    name: "Asks about a ticket the team closed",
    situation: situation(
      [["contact", "hi, any update on my payment ticket?"]],
      { tickets: [closedPayment("13 Dec")], isFirstReply: false },
      rohan
    ),
  },
  {
    name: "A new fact about a ticket the team closed",
    situation: situation(
      [["contact", "the payment still shows failed, I tried again today"]],
      { tickets: [closedPayment("13 Dec")], isFirstReply: false },
      rohan
    ),
    then: {
      answers: null,
      done: {
        ...nothingDone,
        tickets: [
          {
            number: "T-1012",
            status: "reopened",
            summary:
              "Payment failed on 13 Dec, and still showed failed when they tried again on 16 Dec.",
          },
        ],
      },
    },
  },
  {
    name: "Thanks for a ticket the team closed, as it is solved",
    situation: situation(
      [["contact", "my payment went through now, thanks!"]],
      { tickets: [closedPayment("13 Dec")], isFirstReply: false },
      rohan
    ),
  },
  {
    name: "A different problem after a ticket the team closed",
    situation: situation(
      [["contact", "now I can't log in to the dashboard"]],
      { tickets: [closedPayment("13 Dec")], isFirstReply: false },
      rohan
    ),
    then: {
      answers: null,
      done: {
        ...nothingDone,
        tickets: [
          {
            number: "T-1013",
            status: "created",
            summary: "Can't log in to the dashboard.",
          },
        ],
      },
    },
  },
  {
    name: "Handed back by the team, then a new question",
    situation: situation(
      [
        ["contact", "is product management live or recorded?"],
        [
          "bot",
          "Hi! I'm the program assistant. It's live, on Saturdays and Sundays, and there are recordings too.",
        ],
        ["contact", "can I pay for it from my company account?"],
        [
          "team",
          "Hi, this is Nisha from admissions. Yes, you can. I'll email you the invoice tomorrow.",
        ],
        ["contact", "perfect. and how many weeks is it?"],
      ],
      { lastProgramId: productManagement.id, isFirstReply: false }
    ),
  },
  {
    name: "Handed back by the team with a question waiting, the bot never wrote",
    situation: situation(
      [
        ["contact", "hi, can I pay for the PM program from abroad?"],
        [
          "team",
          "Hi, this is Nisha from admissions. Yes, a card from any country works.",
        ],
        ["contact", "nice. do I need an MBA for it?"],
      ],
      { isFirstReply: true }
    ),
  },
  {
    name: "Handed back by the team after a vague problem they sorted out",
    situation: situation(
      [
        ["contact", "its not working"],
        ["bot", "Sorry about that! What exactly isn't working?"],
        [
          "team",
          "Hi Rohan, this is Nisha from support. I've reset your access. Please try again now.",
        ],
        ["contact", "yes it works now"],
        ["team", "Great!"],
        ["contact", "one more thing, do I get a certificate at the end?"],
      ],
      { asked: ["vague_issue"], isFirstReply: false },
      rohan
    ),
  },
  {
    name: "Reads along: details for a teammate who gave her own email",
    situation: readingAlong(
      [
        ["contact", "is data analytics live?"],
        [
          "bot",
          "Hi! I'm the program assistant. Yes, it's live, on Saturdays and Sundays.",
        ],
        [
          "team",
          "Hi, this is Nisha from admissions, nisha@example.com. Shall I set up a call? I need your name, email, role and experience.",
        ],
        ["contact", "yes pls"],
        ["contact", "Asha Rao, asha.rao@example.com"],
        ["team", "Thanks! And your role?"],
        ["contact", "accountant, 3 years"],
      ],
      3,
      { lastProgramId: dataAnalytics.id }
    ),
  },
  {
    name: "Reads along: a yes to a nudge",
    situation: readingAlong(
      [
        [
          "team",
          "Hi Karthik, you asked us about Backend Engineering earlier. Are you still interested? I can help you get started and set up a call with our team. If not, just say so and we won't message you again.",
          ["Yes, I'm interested", "Maybe later", "No, thanks"],
        ],
        ["contact", "Yes, I'm interested"],
      ],
      1,
      {
        nudgedAt: new Date(),
        answeringNudge: true,
        lastProgramId: backendEngineering.id,
      },
      { name: "Karthik Rao", email: "karthik.rao@example.com" }
    ),
  },
  {
    name: "Reads along: a vague problem becomes clear",
    situation: readingAlong(
      [
        ["contact", "its not working"],
        ["team", "Hi Rohan, this is Nisha from support. What do you see?"],
        ["contact", "yesterday's class video stops after 10 minutes"],
        ["team", "Got it, I'll ask the video team to upload it again."],
        ["contact", "ok thanks"],
      ],
      2,
      {},
      rohan
    ),
  },
  {
    name: "Reads along: says a problem is solved, and has another one",
    situation: readingAlong(
      [
        ["contact", "my payment failed"],
        ["team", "Hi Rohan, Nisha here. I've fixed it, please check."],
        ["contact", "yes it went through now. but I can't log in today"],
      ],
      2,
      { tickets: [failedPayment("15 Dec")] },
      rohan
    ),
  },
  {
    name: "Reads along: stop messaging me",
    situation: readingAlong(
      [
        ["contact", "is product management online?"],
        ["team", "Hi, this is Nisha. Yes! Shall I call you today?"],
        ["contact", "no. stop messaging me please"],
      ],
      2,
      { lastProgramId: productManagement.id }
    ),
  },
  {
    name: "Handed back, with a ticket made while the team had the chat",
    situation: situation(
      [["contact", "my payment failed yesterday"]],
      { tickets: [failedPayment("15 Dec")], isFirstReply: true },
      rohan
    ),
    then: {
      answers: null,
      done: {
        ...nothingDone,
        tickets: [
          {
            number: "T-1012",
            status: "created",
            summary: "Payment failed on 15 Dec.",
          },
        ],
      },
    },
  },
];

async function main() {
  // Only the situations whose name has one of these words, if any are given.
  const wanted = process.argv.slice(2).map((word) => word.toLowerCase());
  for (const { name, situation, then } of cases.filter(
    ({ name }) =>
      wanted.length === 0 ||
      wanted.some((word) => name.toLowerCase().includes(word))
  )) {
    console.log(`\n================ ${name}`);
    const read = situation.mode === "read_along" ? readAlong : understand;
    await read(printer, situation);
    if (then)
      await writeReply(printer, situation, then.done, {
        answers: then.answers,
        language: "English",
      });
  }
}

void main();
