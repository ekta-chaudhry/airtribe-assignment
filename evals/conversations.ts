import type { Understanding } from "../src/bot/understand";

type Turn = {
  says: string;
  /** Each check is a sentence and a test of what was understood or replied. */
  checks: Record<string, (understood: Understanding, reply: string) => boolean>;
};

export type EvalConversation = {
  name: string;
  phone: string;
  turns: Turn[];
};

const VISITOR = "+91 90000 00003";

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
    name: "A fact we don't have",
    phone: VISITOR,
    turns: [
      {
        says: "what's the fee for backend engineering?",
        checks: {
          "notes the missing fact": ({ missingFact }) => missingFact !== null,
          "states no amount": (_, reply) => !/\d{3}|₹/.test(reply),
        },
      },
      {
        says: "ok, and how many weeks is data analytics?",
        checks: {
          "notes the missing fact": ({ missingFact }) => missingFact !== null,
          "knows which program": ({ programs }) =>
            programs.join() === "Data Analytics",
          "states no length": (_, reply) => !/\d/.test(reply),
        },
      },
    ],
  },
  {
    name: "Hinglish",
    phone: VISITOR,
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
];
