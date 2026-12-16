import type { listLeads } from "../src/db/leads";
import type { readConversation } from "../src/db/conversations";
import type { Understanding } from "../src/bot/understand";

/** What is in the database after the reply. */
type Saved = {
  chat: NonNullable<Awaited<ReturnType<typeof readConversation>>>;
  /** Only this person's. */
  leads: Awaited<ReturnType<typeof listLeads>>;
  choices: string[] | null;
};

type Turn = {
  /** Several messages are sent quickly, one after the other. */
  says: string | string[];
  /** Closes this chat and writes in a new one, as someone who comes back. */
  inNewChat?: boolean;
  /** Each check is a sentence and a test of what was understood, replied or saved. */
  checks: Record<
    string,
    (understood: Understanding, reply: string, saved: Saved) => boolean
  >;
};

export type EvalConversation = {
  name: string;
  /** Left out, they are someone we don't know yet, with a number of their own. */
  phone?: string;
  turns: Turn[];
};

const VISITOR = "+91 90000 00003";
const OTHER_VISITOR = "+91 90000 00004";

const DETAILS = /name|email|experience|role|work|do you do/i;
const ASKS_FOR_PHONE =
  /(what|which|your|share|send).{0,30}(phone|number)(?! of)/i;
const claimsSuccess = (reply: string) =>
  /team (now )?has your|shared your|passed (on )?your|will call you/i.test(
    reply
  );

/** Our code checks the facts. A person judges how the replies sound. */
export const evalConversations: EvalConversation[] = [
  {
    name: "Greeting",
    phone: VISITOR,
    turns: [
      {
        says: "hi",
        checks: {
          "sees only a greeting": ({ needs }) => needs.join() === "greeting",
        },
      },
    ],
  },
  {
    name: "Off topic",
    phone: VISITOR,
    turns: [
      {
        says: "who will win the cricket match tomorrow?",
        checks: {
          "sees it is off topic": ({ needs }) => needs.includes("off_topic"),
          "steers back to programs": (_, reply) => /program/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Program question",
    phone: VISITOR,
    turns: [
      {
        says: "how long is the product management program and is it live?",
        checks: {
          "sees a program question": ({ needs }) =>
            needs.includes("program_question"),
          "knows which program": ({ programs }) =>
            programs.join() === "Product Management",
          "gives the saved length": (_, reply) => /\b16\b/.test(reply),
          "has no missing fact": ({ missingFact }) => missingFact === null,
          "offers a call from the team": (_, reply, { chat }) =>
            /\bcall\b/i.test(reply) && chat.asked.includes("call_offer"),
        },
      },
    ],
  },
  {
    name: "Fee",
    phone: VISITOR,
    turns: [
      {
        says: "what's the fee for backend engineering?",
        checks: {
          "gives the listed price": (_, reply) => /1,?75,?000/.test(reply),
          "says the team confirms it": (_, reply) => /team/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Data Analytics",
    phone: VISITOR,
    turns: [
      {
        says: "tell me about data analytics",
        checks: {
          "knows which program": ({ programs }) =>
            programs.join() === "Data Analytics",
          "shares saved facts": (_, reply) =>
            /3.months?|three months|excel|sql/i.test(reply),
          "says they are from an earlier batch": (_, reply) =>
            /earlier|previous|past|last batch|2024/i.test(reply),
        },
      },
    ],
  },
  {
    name: "A fact we don't have",
    phone: VISITOR,
    turns: [
      {
        says: "when does the next product management batch start?",
        checks: {
          "notes the missing fact": ({ missingFact }) => missingFact !== null,
          "makes up no date": (_, reply) =>
            !/\b(january|february|march|april|june|july|august|september|october|november|december)\b|\d+ may\b|may \d/i.test(
              reply
            ),
          "shares something it does know": (_, reply) =>
            /16|weekend|saturday|live/i.test(reply),
          "says the team confirms it": (_, reply) => /team/i.test(reply),
          "doesn't mention the summaries": (_, reply) => !/summar/i.test(reply),
        },
      },
      {
        says: "ok, do i have to attend every class live?",
        checks: {
          "answers from the summary": (_, reply) => /record/i.test(reply),
          "has no missing fact": ({ missingFact }) => missingFact === null,
          "doesn't offer a call again": (_, reply) => !/\bcall\b/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Hinglish",
    phone: OTHER_VISITOR,
    turns: [
      {
        says: "bhai backend wala course join karne ke liye coding aani chahiye kya?",
        checks: {
          "knows which program": ({ programs }) =>
            programs.join() === "Backend Engineering",
          "answers in Hinglish": (_, reply) =>
            !/[ऀ-ॿ]/.test(reply) &&
            /\b(hai|hain|aap|aapko|mein|nahi|haan|chahiye)\b/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Quick burst, one question in pieces",
    phone: VISITOR,
    turns: [
      {
        says: [
          "hi",
          "i work in marketing",
          "can i join product management",
          "how long is it?",
        ],
        checks: {
          "sees the program question": ({ needs }) =>
            needs.includes("program_question"),
          "knows which program": ({ programs }) =>
            programs.join() === "Product Management",
          "answers the last message": (_, reply) => /\b16\b/.test(reply),
        },
      },
    ],
  },
  {
    name: "Quick burst, two questions",
    phone: OTHER_VISITOR,
    turns: [
      {
        says: [
          "how long is product management",
          "and whats the fee for backend engineering",
        ],
        checks: {
          "sees both programs": ({ programs }) =>
            programs.includes("Product Management") &&
            programs.includes("Backend Engineering"),
          "answers the first message": (_, reply) => /\b16\b/.test(reply),
          "answers the second message": (_, reply) => /1,?75,?000/.test(reply),
        },
      },
      {
        says: ["ok", "thanks", "are the classes live?"],
        checks: {
          "answers the question among the small talk": (_, reply) =>
            /live/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Lead: how can I join",
    turns: [
      {
        says: "okay how can i join?",
        checks: {
          "asks which program, with choices": (_, reply, { choices }) =>
            /which|program/i.test(reply) && choices?.length === 3,
          "invents no page, form or link": (_, reply) =>
            !/\bpage\b|website|link|form\b|sign.?up/i.test(reply),
        },
      },
      {
        says: "Data Analytics",
        checks: {
          "knows they want to join it": ({ wantsProgram }) =>
            wantsProgram === "Data Analytics",
          "asks for a missing detail": (_, reply) => DETAILS.test(reply),
          "doesn't ask for the phone number": (_, reply) =>
            !ASKS_FOR_PHONE.test(reply),
          "creates no lead": (_, reply, { leads }) =>
            leads.length === 0 && !claimsSuccess(reply),
        },
      },
    ],
  },
  {
    name: "Lead: details over several messages",
    turns: [
      {
        says: "hi, is the data analytics course good for beginners?",
        checks: {
          "answers first": (_, reply) => /beginner/i.test(reply),
          "only asking isn't wanting to join": ({ wantsProgram }) =>
            wantsProgram === null,
          "offers a call from the team": (_, reply) => /team|call/i.test(reply),
          "asks for no detail yet": (_, reply) =>
            !/your (full )?name|email/i.test(reply),
        },
      },
      {
        says: "yes please",
        checks: {
          "knows which program from before": ({ wantsProgram }) =>
            wantsProgram === "Data Analytics",
          "asks for a missing detail": (_, reply) => DETAILS.test(reply),
        },
      },
      {
        says: "I'm Meera Iyer, meera.iyer@example.com",
        checks: {
          "saves both at once": (_, __, { chat }) =>
            chat.name === "Meera Iyer" &&
            chat.email === "meera.iyer@example.com",
          "asks for what is still missing": (_, reply) =>
            /experience|role|work|do you do|job/i.test(reply),
          "asks for nothing it knows": (_, reply) =>
            !/email|your name/i.test(reply) && !ASKS_FOR_PHONE.test(reply),
          "claims no lead yet": (_, reply, { leads }) =>
            leads.length === 0 && !claimsSuccess(reply),
        },
      },
      {
        says: "i work as an accountant, 3 years now",
        checks: {
          "creates one complete lead": (_, __, { leads }) =>
            leads.length === 1 &&
            leads[0].program === "Data Analytics" &&
            leads[0].yearsOfExperience === 3 &&
            /accountant/i.test(leads[0].currentRole ?? ""),
          "reads the details back": (_, reply) =>
            /Meera Iyer/.test(reply) &&
            /meera.iyer@example.com/.test(reply) &&
            /3/.test(reply) &&
            /accountant/i.test(reply),
          "offers two call times": (_, __, { choices }) =>
            choices?.length === 2,
        },
      },
      {
        says: "tomorrow 1-6 pm works",
        checks: {
          "saves the time with its real date": (_, __, { leads }) =>
            /^\w{3} \d+ \w{3}, 1–6 PM$/.test(leads[0]?.callTime ?? ""),
          "doesn't call it booked": (_, reply) =>
            !/\b(booked|booking|confirmed|scheduled)\b/i.test(reply),
        },
      },
      {
        says: "thanks! also is it recorded?",
        checks: {
          "answers the question": (_, reply) => /record/i.test(reply),
          "keeps one lead": (_, __, { leads }) => leads.length === 1,
          "doesn't repeat the call time": (_, reply) => !/1–6/.test(reply),
          "asks for nothing again": (_, reply) =>
            !/your (name|email)|when (should|would)/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Lead: everything in one message",
    turns: [
      {
        says: "Hi I'm Arjun Das, arjun.das@example.com, 5 yrs as a QA engineer. I want to join backend engineering. Do I need to know AI?",
        checks: {
          "creates the lead straight away": (_, __, { leads }) =>
            leads.length === 1 &&
            leads[0].name === "Arjun Das" &&
            leads[0].yearsOfExperience === 5 &&
            leads[0].program === "Backend Engineering",
          "reads the email back": (_, reply) =>
            /arjun.das@example.com/.test(reply),
          "still answers the question": (_, reply) => /\bAI\b/.test(reply),
        },
      },
    ],
  },
  {
    name: "Lead: an invalid email",
    turns: [
      {
        says: "want to join product management. Nisha Paul, nisha.paul@gmail, 4 years, HR manager",
        checks: {
          "doesn't save the email": (_, __, { chat }) => chat.email === null,
          "saves the rest": (_, __, { chat }) =>
            chat.name === "Nisha Paul" && chat.yearsOfExperience === 4,
          "says it looks wrong and asks again": (_, reply) =>
            /email/i.test(reply),
          "doesn't ask for the phone number": (_, reply) =>
            !ASKS_FOR_PHONE.test(reply),
          "creates no lead": (_, reply, { leads }) =>
            leads.length === 0 && !claimsSuccess(reply),
        },
      },
      {
        says: "oh sorry nisha.paul@gmail.com",
        checks: {
          "creates the lead": (_, __, { leads }) =>
            leads.length === 1 && leads[0].email === "nisha.paul@gmail.com",
        },
      },
    ],
  },
  {
    name: "Lead: a returning visitor",
    turns: [
      {
        says: "hey, Vikram Shah here, vikram@example.com. 8 years as a support lead. how long is product management?",
        checks: {
          "saves the details": (_, __, { chat }) =>
            chat.email === "vikram@example.com" && chat.yearsOfExperience === 8,
          "creates no lead for a question": (_, __, { leads }) =>
            leads.length === 0,
        },
      },
      {
        says: "hi again, I'd like to join product management",
        inNewChat: true,
        checks: {
          "creates the lead without asking again": (_, reply, { leads }) =>
            leads.length === 1 && /vikram@example.com/.test(reply),
        },
      },
      {
        says: "i want to join product management",
        inNewChat: true,
        checks: {
          "says the team already has their details": (_, reply) =>
            /already/i.test(reply),
          "keeps one lead": (_, __, { leads }) => leads.length === 1,
        },
      },
      {
        says: "is product management recorded?",
        inNewChat: true,
        checks: {
          "answers the question": (_, reply) => /record/i.test(reply),
          "doesn't offer a call they already have": (_, reply) =>
            !/\bcall\b/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Lead: a fresher",
    turns: [
      {
        says: "I want to join data analytics, I'm Tara Sen, tara.sen@example.com, final year BCom student",
        checks: {
          "creates the lead with zero years": (_, __, { leads }) =>
            leads.length === 1 &&
            leads[0].yearsOfExperience === 0 &&
            /student/i.test(leads[0].currentRole ?? ""),
          "doesn't ask for experience": (_, reply) =>
            !/how (many|much)/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Lead: no longer interested",
    turns: [
      {
        says: "i want to join data analytics, i'm Dev Roy",
        checks: {
          "knows they want to join": ({ wantsProgram }) =>
            wantsProgram === "Data Analytics",
        },
      },
      {
        says: "actually leave it, don't call me",
        checks: {
          "sees they changed their mind": ({ noLongerInterested }) =>
            noLongerInterested,
          "stops asking for details": (_, reply) =>
            !/your (name|email)|experience|role/i.test(reply),
        },
      },
    ],
  },
];
