import type { Understanding } from "@/bot/understand";

/**
 * Written in our own words from the company's public program pages. Fees and
 * dates are left out on purpose: they change, and the team confirms them.
 */
export const programSummaries = [
  {
    name: "Product Management",
    source: "https://www.airtribe.live/courses/product-management-launchpad",
    checkedOn: "2026-12-16",
    summary:
      "Offered as AI-First Product Management. 16 weeks, about 10 to 12 hours a week, with live online classes on weekends and recordings if you miss one. Covers finding and researching problems, product strategy, writing product specs, design basics, metrics, and building AI products and prototypes. You do an assignment for each module and a final project that you present at a demo day. No MBA or technical background is needed. You get a certificate of completion, and help with resumes, mock interviews and referrals if you meet the conditions. A job is not guaranteed.",
  },
  {
    name: "Data Analytics",
    source: "https://www.airtribe.live",
    checkedOn: "2026-12-16",
    summary:
      "A program for people who want to work with data. There was no public page for it when we checked, so its topics, length, schedule, requirements, projects and certificate are not known here. The team can confirm them.",
  },
  {
    name: "Backend Engineering",
    source: "https://www.airtribe.live/courses/backend-engineering-launchpad",
    checkedOn: "2026-12-16",
    summary:
      "Offered as AI-First Software Engineering. 6 months, about 12 to 14 hours a week, with live online classes on weekends and recordings if you miss one. Covers backend systems, databases, system design, data structures and algorithms, and building applications with AI. You work in Java, Node.js or Python. You do an assignment for each module, build 10 projects and finish with a complete backend application. You need experience with at least one programming language, preferably JavaScript. No AI experience is needed. You get a certificate of completion, and help with resumes, mock interviews and referrals if you meet the conditions. A job is not guaranteed.",
  },
];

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
        },
        reply:
          "No, you don't need an MBA or a technical background for it. Would you like to know what it covers?",
      },
    ],
  },
];
