import type { Understanding } from "../src/bot/understand";

type Turn = {
  /** Several messages are sent quickly, one after the other. */
  says: string | string[];
  /** Each check is a sentence and a test of what was understood or replied. */
  checks: Record<string, (understood: Understanding, reply: string) => boolean>;
};

export type EvalConversation = {
  name: string;
  phone: string;
  turns: Turn[];
};

const VISITOR = "+91 90000 00003";
const OTHER_VISITOR = "+91 90000 00004";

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
          "doesn't mention the team again": (_, reply) => !/team/i.test(reply),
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
];
