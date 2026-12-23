import { setTicketClosed } from "@/db/tickets";
import { eq } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";
import { getDb } from "@/db";
import {
  countLeadsAndTickets,
  listConversations,
  readConversation,
} from "@/db/conversations";
import { listUnfinished } from "@/db/leads";
import { contacts } from "@/db/schema";
import { takeOver } from "@/db/takeover";
import {
  fakeLlm,
  letMinutesPass,
  newChat,
  replyTo,
  say,
  seedProgram,
} from "./helpers";

const LEARNER = "+919000000001";

async function turn(
  chat: number,
  text: string,
  ...answers: Parameters<typeof fakeLlm>
) {
  await say(chat, text);
  await replyTo(chat, fakeLlm(...answers).llm);
}

/** Someone who gives every detail at once, so a lead is created. */
async function leadChat(phone = "98765 43210") {
  const chat = await newChat(phone);
  await turn(
    chat,
    "I want to join data analytics. Meera Iyer, meera@example.com, 3 years, accountant",
    {
      needs: ["interested_in_program"],
      wantsProgram: "Data Analytics",
      details: {
        name: "Meera Iyer",
        email: "meera@example.com",
        yearsOfExperience: 3,
        currentRole: "Accountant",
      },
      reply: "Thanks!",
    },
    {
      reply: `The team will call you about Data Analytics.

Name: Meera Iyer
Email: meera@example.com
Phone: +91 98765 43210
Experience: 3 years
Role: Accountant`,
    }
  );
  return chat;
}

/** An enrolled learner who can't log in, so a ticket is created. */
async function ticketChat() {
  const chat = await newChat(LEARNER);
  await getDb()
    .update(contacts)
    .set({ name: "Rohan Mehta", enrolledProgramId: 1, cohort: 12 })
    .where(eq(contacts.phone, LEARNER));
  await turn(
    chat,
    "I can't log in",
    {
      needs: ["problem"],
      issues: [
        {
          ticket: "new",
          category: "Login",
          summary: "Can't log in to the dashboard",
          saysWhatIsBroken: true,
        },
      ],
      reply: "Sorry about that.",
    },
    { reply: "I've created ticket T-1001." }
  );
  return chat;
}

beforeEach(async () => {
  await seedProgram("Data Analytics");
});

it("labels each chat in the list with its lead and its ticket numbers", async () => {
  const withLead = await leadChat();
  const withTicket = await ticketChat();
  const plain = await newChat("98765 43211");

  const chats = await listConversations();
  const find = (id: number) => chats.find((chat) => chat.id === id)!;

  expect(find(withLead)).toMatchObject({ hasLead: true, tickets: [] });
  expect(find(withTicket)).toMatchObject({
    hasLead: false,
    tickets: ["T-1001"],
  });
  expect(find(plain)).toMatchObject({ hasLead: false, tickets: [] });
});

it("lists the chat with the latest message first, like WhatsApp", async () => {
  const older = await newChat("98765 43211");
  const newer = await newChat("98765 43212");
  await say(older, "hello again");

  const chats = await listConversations();

  expect(chats.map(({ id }) => id)).toEqual([older, newer]);
});

it("counts leads and open tickets for the top bar", async () => {
  expect(await countLeadsAndTickets()).toEqual({ leads: 0, tickets: 0 });

  await leadChat();
  await ticketChat();

  expect(await countLeadsAndTickets()).toEqual({ leads: 1, tickets: 1 });
  await setTicketClosed(1001, true);
  expect(await countLeadsAndTickets()).toEqual({ leads: 1, tickets: 0 });
});

/** Says they want to join Data Analytics and gives only their name. */
async function joinsWithName(chat: number, name = "Leela Menon") {
  await turn(chat, `I want to join data analytics, I'm ${name}`, {
    needs: ["interested_in_program"],
    wantsProgram: "Data Analytics",
    details: { name },
    reply: "Thanks! What's your email?",
  });
}

it("lists people who want to join but haven't given every detail, with what is missing", async () => {
  const chat = await newChat("98765 43212");
  await joinsWithName(chat);

  const [person, ...others] = await listUnfinished();

  expect(others).toEqual([]);
  expect(person).toMatchObject({
    conversationId: chat,
    name: "Leela Menon",
    phone: "+919876543212",
    program: "Data Analytics",
    missing: ["email", "yearsOfExperience", "currentRole"],
  });
  const saved = await readConversation(chat);
  expect(person.messageId).toBe(saved?.messages.at(-2)?.id);
});

it("leaves out people who only asked about a program, and people with a lead", async () => {
  const asked = await newChat("98765 43213");
  await turn(asked, "is data analytics good for beginners?", {
    needs: ["program_question"],
    programs: ["Data Analytics"],
    reply: "Yes.",
  });
  await leadChat();

  expect(await listUnfinished()).toEqual([]);
});

it("lists the person who wrote last first", async () => {
  const leela = await newChat("98765 43212");
  await joinsWithName(leela);
  const arjun = await newChat("98765 43213");
  await joinsWithName(arjun, "Arjun Das");
  await say(leela, "are you there?");

  const unfinished = await listUnfinished();

  expect(unfinished.map(({ conversationId }) => conversationId)).toEqual([
    leela,
    arjun,
  ]);
});

it("leaves out someone who later asked not to be called", async () => {
  const chat = await newChat("98765 43212");
  await joinsWithName(chat);
  await turn(
    chat,
    "please don't call me",
    {
      optsOut: true,
      noLongerInterested: true,
      reply: "No problem!",
    },
    { reply: "Got it, the team won't call you." }
  );

  expect(await listUnfinished()).toEqual([]);
});

it("gives a chat what the team gets from it: the lead, or the tickets with the person's words", async () => {
  const withLead = await readConversation(await leadChat());
  expect(withLead).toMatchObject({
    wantsProgram: "Data Analytics",
    isSample: false,
    leads: [{ program: "Data Analytics", callTime: null }],
    tickets: [],
  });

  const withTicket = await readConversation(await ticketChat());
  expect(withTicket?.tickets).toEqual([
    expect.objectContaining({
      number: "T-1001",
      category: "Login",
      summary: "Can't log in to the dashboard",
      wasEnrolled: true,
      enrolledWith: null,
      words: ["I can't log in"],
    }),
  ]);
});

it("shows which chats the team has", async () => {
  const [taken, late] = [
    await newChat("98765 43210"),
    await newChat("98765 43211"),
  ];
  // One that the bot has.
  await newChat("98765 43212");
  await say(late, "hello");
  await takeOver(late);
  await letMinutesPass(11);
  await takeOver(taken);

  const withTeam = (await listConversations())
    .filter((chat) => chat.withTeam)
    .map(({ id }) => id);
  expect(withTeam).toEqual([taken]);
});
