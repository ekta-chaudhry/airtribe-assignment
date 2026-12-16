import type { listLeads } from "../src/db/leads";
import type { listTickets } from "../src/db/tickets";
import type { readConversation } from "../src/db/conversations";
import type { Understanding } from "../src/bot/understand";

/** What is in the database after the reply. */
type Saved = {
  chat: NonNullable<Awaited<ReturnType<typeof readConversation>>>;
  /** Only this person's. */
  leads: Awaited<ReturnType<typeof listLeads>>;
  /** Only this chat's, newest first. */
  tickets: Awaited<ReturnType<typeof listTickets>>;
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

const LEARNER = "+91 90000 00001";
const OTHER_LEARNER = "+91 90000 00002";

const DETAILS = /name|email|experience|role|work|do you do/i;
const ASKS_FOR_PHONE =
  /(what|which|your|share|send).{0,30}(phone|number)(?! of)/i;
const claimsSuccess = (reply: string) =>
  /team (now )?has your|shared your|passed (on )?your|will call you/i.test(
    reply
  );

/** More than two questions at once is a form, not a chat. */
const asksTwoAtMost = (reply: string) =>
  [/\bname\b/i, /email/i, /experience/i, /role|do you do/i].filter((detail) =>
    detail.test(reply)
  ).length <= 2;
const HINGLISH = /\b(hai|hain|aap|aapko|aapki|mein|nahi|haan|chahiye)\b/i;

/** Asks which number or email they enrolled or paid with. */
const ASKS_ENROLLED_WITH = (reply: string) =>
  /(number|email).*(enrol|pay|paid|used?).*\?/i.test(reply);
const gives = (reply: string, tickets: Saved["tickets"]) =>
  tickets.length > 0 && reply.includes(tickets[0].number);
/** Only a person can keep a promise about when or how it is solved. */
const PROMISES = /\b(hours?|minutes?|today|tomorrow|soon|shortly|refund)\b/i;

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
            !/[ऀ-ॿ]/.test(reply) && HINGLISH.test(reply),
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
          // It may say that there is none.
          "sends them to no page, form or link": (_, reply) =>
            !/https?:|www\.|website|(fill|visit|click|use|on) (in |the |our |this )*(sign.?up|page|form|link)/i.test(
              reply
            ),
        },
      },
      {
        says: "Data Analytics",
        checks: {
          "knows they want to join it": ({ wantsProgram }) =>
            wantsProgram === "Data Analytics",
          "asks for two details at most": (_, reply) => asksTwoAtMost(reply),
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
          "goes on in English": (_, reply) => !HINGLISH.test(reply),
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
          "asks for two details at most": (_, reply) => asksTwoAtMost(reply),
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
  {
    name: "Ticket: a clear problem",
    phone: LEARNER,
    turns: [
      {
        says: "hi i cant log in to my dashboard, it says wrong password",
        checks: {
          "creates one Login ticket": (_, __, { tickets }) =>
            tickets.length === 1 && tickets[0].category === "Login",
          "has their own words": (_, __, { tickets }) =>
            /wrong password/.test(tickets[0]?.messages[0].text ?? ""),
          "gives the number": (_, reply, { tickets }) => gives(reply, tickets),
          "doesn't ask what they enrolled with": (_, reply) =>
            !ASKS_ENROLLED_WITH(reply),
          "promises no time": (_, reply) => !PROMISES.test(reply),
        },
      },
      {
        says: "ok thanks",
        checks: {
          "keeps one ticket, with nothing added": (_, __, { tickets }) =>
            tickets.length === 1 && tickets[0].messages.length === 1,
        },
      },
    ],
  },
  {
    name: "Ticket: vague, then clear",
    phone: LEARNER,
    turns: [
      {
        says: "its not working",
        checks: {
          "asks one question": (_, reply) =>
            (reply.match(/\?/g) ?? []).length === 1,
          "creates no ticket yet": (_, reply, { tickets }) =>
            tickets.length === 0 && !/T-\d/.test(reply),
          "saves that it asked": (_, __, { chat }) =>
            chat.asked.includes("vague_issue"),
        },
      },
      {
        says: "the recordings page, it stays blank",
        checks: {
          "creates a Recording ticket with both messages": (
            _,
            __,
            { tickets }
          ) =>
            tickets.length === 1 &&
            tickets[0].category === "Recording" &&
            tickets[0].messages.length === 2,
          "gives the number": (_, reply, { tickets }) => gives(reply, tickets),
        },
      },
    ],
  },
  {
    name: "Ticket: still vague",
    phone: OTHER_LEARNER,
    turns: [
      {
        says: "something is wrong, please help",
        checks: {
          "asks and creates no ticket yet": (_, reply, { tickets }) =>
            reply.includes("?") && tickets.length === 0,
        },
      },
      {
        says: "idk its just broken",
        checks: {
          "creates a ticket anyway": (_, reply, { tickets }) =>
            tickets.length === 1 && gives(reply, tickets),
          "doesn't ask again": (_, reply) => !reply.includes("?"),
        },
      },
    ],
  },
  {
    name: "Ticket: more detail later",
    phone: LEARNER,
    turns: [
      {
        says: "recording of the week 3 class is missing",
        checks: {
          "creates one Recording ticket": (_, __, { tickets }) =>
            tickets.length === 1 && tickets[0].category === "Recording",
        },
      },
      {
        says: "is it live or recorded, the product management course?",
        checks: {
          "answers without touching the ticket": (_, reply, { tickets }) =>
            /live/i.test(reply) && tickets[0].messages.length === 1,
          "saves that it offered a call": (_, reply, { chat }) =>
            chat.asked.includes("call_offer") === /\bcall\b/i.test(reply),
        },
      },
      {
        says: "btw it was the saturday session, taught by Ankit",
        checks: {
          "adds it to the same ticket": (_, __, { tickets }) =>
            tickets.length === 1 && tickets[0].messages.length === 2,
          "keeps the week and adds the day": (_, __, { tickets }) =>
            /3/.test(tickets[0].summary) && /sat/i.test(tickets[0].summary),
          "gives the number": (_, reply, { tickets }) => gives(reply, tickets),
        },
      },
    ],
  },
  {
    name: "Ticket: the same problem in other words",
    phone: OTHER_LEARNER,
    turns: [
      {
        says: "I'm unable to log in to the learner portal",
        checks: {
          "creates one ticket": (_, __, { tickets }) => tickets.length === 1,
        },
      },
      {
        says: "still locked out of my account, cant get into the portal at all",
        checks: {
          "keeps one ticket and adds the message": (_, __, { tickets }) =>
            tickets.length === 1 && tickets[0].messages.length === 2,
          "doesn't say a new one was made": (_, reply) =>
            !/(created|raised|opened|new ticket)/i.test(reply),
        },
      },
    ],
  },
  {
    name: "Ticket: two different recordings",
    phone: LEARNER,
    turns: [
      {
        says: "the recording for week 2 isn't there",
        checks: {
          "creates one ticket": (_, __, { tickets }) => tickets.length === 1,
        },
      },
      {
        says: "week 5 recording is also missing",
        checks: {
          "creates a second ticket": (_, __, { tickets }) =>
            tickets.length === 2 &&
            /5/.test(tickets[0].summary) &&
            /2/.test(tickets[1].summary),
          "gives the new number": (_, reply, { tickets }) =>
            gives(reply, tickets),
        },
      },
    ],
  },
  {
    name: "Ticket: a second problem, in a quick burst",
    phone: OTHER_LEARNER,
    turns: [
      {
        says: "i cant log in",
        checks: {
          "creates a Login ticket": (_, __, { tickets }) =>
            tickets.length === 1 && tickets[0].category === "Login",
        },
      },
      {
        says: ["hey", "also i was charged twice", "for my last emi"],
        checks: {
          "creates one Payment ticket": (_, __, { tickets }) =>
            tickets.length === 2 && tickets[0].category === "Payment",
          "leaves the first one alone": (_, __, { tickets }) =>
            tickets[1]?.messages.length === 1,
          "promises no time or refund": (_, reply) => !PROMISES.test(reply),
        },
      },
    ],
  },
  {
    name: "Ticket: not enrolled, failed payment",
    turns: [
      {
        says: "i paid for data analytics yesterday, money got cut but it says payment failed",
        checks: {
          "creates a Payment ticket marked as not enrolled": (
            _,
            __,
            { tickets }
          ) =>
            tickets.length === 1 &&
            tickets[0].category === "Payment" &&
            !tickets[0].wasEnrolled,
          "gives the number": (_, reply, { tickets }) => gives(reply, tickets),
          "asks what they enrolled with": (_, reply) =>
            ASKS_ENROLLED_WITH(reply),
        },
      },
      {
        says: "i used zoya.k@example.com",
        checks: {
          "puts it on the ticket": (_, __, { tickets }) =>
            tickets.length === 1 &&
            tickets[0].enrolledWith === "zoya.k@example.com",
          "not on the profile, and they stay not enrolled": (_, __, { chat }) =>
            chat.email === null && chat.enrolledProgram === null,
        },
      },
      {
        says: "ok when will it be fixed?",
        checks: {
          "makes up no time": (_, reply) =>
            !/\b\d+\b(?<!T-\d+)|within|tomorrow/i.test(reply),
          "doesn't ask again what they enrolled with": (_, reply) =>
            !ASKS_ENROLLED_WITH(reply),
          "keeps one ticket": (_, __, { tickets }) => tickets.length === 1,
        },
      },
    ],
  },
  {
    name: "Two needs: can't log in, and a question",
    phone: LEARNER,
    turns: [
      {
        says: "I can't log in, and do you have a product course?",
        checks: {
          "creates the ticket and gives its number": (_, reply, { tickets }) =>
            tickets.length === 1 && gives(reply, tickets),
          "answers about the program": (_, reply) =>
            /product management/i.test(reply),
        },
      },
      {
        says: "yes id like to join that one, please have someone call me",
        checks: {
          "keeps one ticket": (_, __, { tickets }) => tickets.length === 1,
          "goes on with the lead": ({ wantsProgram }, reply) =>
            wantsProgram === "Product Management" &&
            (DETAILS.test(reply) || claimsSuccess(reply)),
        },
      },
    ],
  },
  {
    name: "Two needs: failed payment, and joining",
    turns: [
      {
        says: "my payment failed yesterday. also i want to join backend engineering",
        checks: {
          "creates the ticket": (_, reply, { tickets }) =>
            tickets.length === 1 && gives(reply, tickets),
          "knows the program": ({ wantsProgram }) =>
            wantsProgram === "Backend Engineering",
          "asks only what they enrolled with": (_, reply) =>
            ASKS_ENROLLED_WITH(reply) && !/your name|experience/i.test(reply),
        },
      },
      {
        says: "98111 22333",
        checks: {
          "puts it on the ticket, not on the profile": (
            _,
            __,
            { tickets, chat }
          ) =>
            /98111 ?22333/.test(tickets[0]?.enrolledWith ?? "") &&
            chat.preferredPhone === null,
          "now asks for the lead's details": (_, reply) => DETAILS.test(reply),
        },
      },
      {
        says: "Kabir Anand, kabir.anand@example.com, 6 years, backend developer",
        checks: {
          "creates the lead": (_, __, { leads }) =>
            leads.length === 1 && leads[0].email === "kabir.anand@example.com",
          "leaves the ticket alone": (_, reply, { tickets }) =>
            tickets.length === 1 &&
            tickets[0].messages.length === 2 &&
            !/T-\d/.test(reply),
        },
      },
    ],
  },
];
