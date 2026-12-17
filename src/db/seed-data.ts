import type { Understanding } from "@/bot/understand";

/**
 * Written in our own words from the company's public program pages. Fees are the
 * listed ones on the day we checked. Start dates and enrolment deadlines are
 * left out on purpose: they change every few weeks, so the team confirms them.
 */
export const programSummaries = [
  {
    name: "Product Management",
    source: "https://www.airtribe.live/courses/product-management-launchpad",
    checkedOn: "2026-12-16",
    summary: `Offered as AI-First Product Management.
Length and timing: 16 weeks, about 10 to 12 hours a week. Live online classes on Saturdays and Sundays, 11 AM to 1 PM IST, and a question session on Saturdays, 5 to 6:30 PM. Attending live is recommended, not required: there are recordings, which you can watch for 1 year from the start.
Content: finding and researching problems, product strategy, writing product specs, design basics, metrics, and building AI products and prototypes. An assignment for each module and a final project presented at a demo day.
Who it's for: no MBA or technical background is needed.
After it: a certificate of completion, and help with resumes, mock interviews and referrals if you meet the conditions. A job is not guaranteed.
Fee: listed at ₹1,75,000, with a special price of ₹1,44,999 for a limited number of seats. No-cost EMI over 3, 6, 9 or 12 months. Cards, UPI and net banking work. Some partial scholarships, including up to ₹10,000 for college students.`,
  },
  {
    name: "Data Analytics",
    source: "https://www.airtribe.live/courses/data-analytics-launchpad",
    checkedOn: "2026-12-16",
    summary: `These facts are from an earlier batch, which started in April 2024. The next batch may differ.
Length and timing: 3 months, about 12 to 14 hours a week. Live online classes on Saturdays and Sundays, 10 AM to 1 PM IST, and a question session on Saturdays, 5 to 7 PM. Attending live is recommended, not required: there are recordings if you miss a class.
Content: Excel, SQL, Python for data analysis, charts, and presenting findings. Weekly assignments and a final project.
Who it's for: beginners and intermediates. A bachelor's degree is required. The page says both that programming experience is required and that it isn't, so the team should confirm that.
After it: a certificate, 1:1 mock interviews, and help with resumes, LinkedIn and referrals. A job is not guaranteed.
Fee: listed at ₹75,000. Credit card EMI over 3, 6 or 12 months. Cards, UPI and net banking work. Some partial scholarships, including up to ₹10,000 for college students.`,
  },
  {
    name: "Backend Engineering",
    source: "https://www.airtribe.live/courses/backend-engineering-launchpad",
    checkedOn: "2026-12-16",
    summary: `Offered as AI-First Software Engineering.
Length and timing: 6 months, about 12 to 14 hours a week. Live online classes on Saturdays and Sundays, 11 AM to 1 PM and 5 to 7 PM IST. Attending live is recommended, not required: there are recordings if you miss a class.
Content: backend systems, databases, system design, data structures and algorithms, and building applications with AI, in Java, Node.js or Python. An assignment for each module, 10 projects, and a complete backend application at the end.
Who it's for: you need experience with at least one programming language, preferably JavaScript. No AI experience is needed.
After it: a certificate of completion, and help with resumes, mock interviews and referrals if you meet the conditions. A job is not guaranteed.
Fee: listed at ₹1,75,000, with a special price of ₹1,49,999 for a limited number of seats. No-cost EMI is available. Cards, UPI and net banking work. Some partial scholarships, including up to ₹10,000 for college students.`,
  },
];

/** Neither sample visitor has given a detail or asked to join yet. */
const onlyAsked = {
  wantsProgram: null,
  details: {
    name: null,
    email: null,
    phone: null,
    yearsOfExperience: null,
    currentRole: null,
  },
  noLongerInterested: false,
  optsOut: false,
  callTime: null,
  asksWhichProgram: false,
  declinesCall: false,
  detailsQuestion: "",
  issues: [],
  enrolledWith: null,
};

type SampleTurn = { text: string; understood: Understanding; reply: string };

type Person = {
  phone: string;
  name: string;
  /** Shown next to the name in the list of people to chat as. */
  about: string;
  email?: string;
  yearsOfExperience?: number;
  currentRole?: string;
  enrolled?: { program: string; cohort: number };
  earlierChat?: SampleTurn[];
};

/** Made-up people for trying the bot. */
export const readyMadePeople: Person[] = [
  {
    phone: "+919000000001",
    name: "Rohan Mehta",
    about: "enrolled in Data Analytics, Cohort 12",
    email: "rohan.mehta@example.com",
    enrolled: { program: "Data Analytics", cohort: 12 },
  },
  {
    phone: "+919000000002",
    name: "Priya Nair",
    about: "enrolled in Product Management, Cohort 8",
    email: "priya.nair@example.com",
    yearsOfExperience: 4,
    currentRole: "Business analyst",
    enrolled: { program: "Product Management", cohort: 8 },
  },
  {
    phone: "+919000000003",
    name: "Karthik Rao",
    about: "visitor who asked about Backend Engineering and left",
    email: "karthik.rao@example.com",
    earlierChat: [
      {
        text: "Hi, is the backend program live or recorded?",
        understood: {
          needs: ["greeting", "program_question"],
          programs: ["Backend Engineering"],
          missingFact: null,
          ...onlyAsked,
        },
        reply:
          "Hi Karthik! The classes are live and online on weekends, and you get the recording if you miss one.",
      },
    ],
  },
  {
    phone: "+919000000004",
    name: "Sneha Kulkarni",
    about: "visitor who asked about Product Management and left",
    yearsOfExperience: 2,
    currentRole: "Customer support executive",
    earlierChat: [
      {
        text: "Do I need an MBA for the product management course?",
        understood: {
          needs: ["program_question"],
          programs: ["Product Management"],
          missingFact: null,
          ...onlyAsked,
        },
        reply:
          "No, you don't need an MBA or a technical background for it. Would you like to know what it covers?",
      },
    ],
  },
];

/** Where the recorded sample chat is kept. `evals/record-sample.ts` writes it. */
export const SAMPLE_CHAT_FILE = "src/db/sample-chat.json";

/** The person in the sample chat, and what they write to the real bot. */
export const samplePerson = {
  phone: "+919800099397",
  says: [
    "hi, is the data analytics course good for beginners?",
    "I'm Meera Iyer, meera.iyer@example.com",
    "i work as an accountant, 3 years now",
    "the 1-6 pm one works",
    "thanks! also is it recorded?",
  ],
};
