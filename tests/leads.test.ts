import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readConversation } from "@/db/conversations";
import { listLeads } from "@/db/leads";
import {
  fakeLlm,
  letTheMarkExpire,
  meanwhile,
  newChat,
  replyTo,
  say,
  seedProgram,
} from "./helpers";

const asha = {
  name: "Asha Verma",
  email: "asha@example.com",
  yearsOfExperience: 3,
  currentRole: "Accountant",
};
/** Everything at once. The phone number is known from the start of the chat. */
const everything = {
  needs: ["interested_in_program" as const],
  programs: ["Data Analytics"],
  wantsProgram: "Data Analytics",
  details: asha,
  reply: "Thanks! What else would you like to know?",
};
const readBack = {
  reply: `Thanks, Asha! The team will call you about Data Analytics. Here's what they have:

Name: Asha Verma
Email: asha@example.com
Phone: +91 98765 43210
Experience: 3 years
Role: Accountant

Is anything wrong?`,
};

/** Sends one message and replies to it with the chosen LLM answers. */
async function turn(
  chat: number,
  text: string,
  ...answers: Parameters<typeof fakeLlm>
) {
  await say(chat, text);
  const { llm, requests } = fakeLlm(...answers);
  const result = await replyTo(chat, llm);
  const saved = (await readConversation(chat))!;
  return { result, requests, saved, reply: saved.messages.at(-1)! };
}

beforeEach(async () => {
  await seedProgram("Data Analytics");
  await seedProgram("Product Management");
});

describe("the profile", () => {
  it("keeps details as soon as they are given, and knows them in a later chat", async () => {
    const first = await newChat();
    const { saved, requests, reply } = await turn(
      first,
      "I'm Asha, asha@example.com",
      {
        details: { name: "Asha", email: "asha@example.com" },
        reply: "Nice to meet you, Asha! What do you do at the moment?",
      }
    );
    expect(saved).toMatchObject({ name: "Asha", email: "asha@example.com" });
    // Saving a detail needs no second call: the draft is sent.
    expect(requests).toHaveLength(1);
    expect(reply.text).toContain("What do you do at the moment?");

    const later = await newChat();
    const { requests: next } = await turn(later, "hi", { reply: "Hi Asha!" });
    const instructions = next[0].messages[0].content;
    expect(instructions).toContain("Their name: Asha");
    expect(instructions).toContain("Their email: asha@example.com");
    expect(instructions).toContain(
      "Details still missing for a call: years of experience, current role"
    );
  });

  it("keeps what it knows when a later message gives only one detail", async () => {
    const chat = await newChat();
    await turn(chat, "I'm Asha", {
      details: { name: "Asha" },
      reply: "Hi Asha!",
    });
    const { saved } = await turn(chat, "I'm a fresher", {
      details: { yearsOfExperience: 0, currentRole: "Fresher" },
      reply: "Great!",
    });
    expect(saved).toMatchObject({
      name: "Asha",
      yearsOfExperience: 0,
      currentRole: "Fresher",
    });
  });
});

describe("a detail that isn't valid", () => {
  it.each([
    ["email", "asha@gmail"],
    ["email", "asha.example.com"],
    ["phone", "12345"],
    ["yearsOfExperience", 120],
  ] as const)(
    "is never saved, and is asked for again (%s: %s)",
    async (detail, written) => {
      const chat = await newChat();
      const { saved, requests, reply } = await turn(
        chat,
        `it's ${written}`,
        { details: { [detail]: written }, reply: "Thanks, got it!" },
        { reply: "That doesn't look right. Could you send it again?" }
      );
      expect(saved).toMatchObject({
        email: null,
        preferredPhone: null,
        yearsOfExperience: null,
        phone: "+919876543210",
      });
      // The draft thought it was fine, so a second call writes the reply.
      expect(requests).toHaveLength(2);
      expect(JSON.stringify(requests[1].messages)).toContain(String(written));
      expect(reply.text).toBe(
        "That doesn't look right. Could you send it again?"
      );
    }
  );

  it("doesn't replace the valid one we have, or stop the others from being saved", async () => {
    const chat = await newChat();
    await turn(chat, "asha@example.com", {
      details: { email: "asha@example.com" },
      reply: "Thanks!",
    });
    const { saved, reply } = await turn(
      chat,
      "I'm Asha, actually use asha@work",
      { details: { name: "Asha", email: "asha@work" }, reply: "Done!" },
      "timeout",
      "timeout"
    );
    expect(saved).toMatchObject({ name: "Asha", email: "asha@example.com" });
    // The fixed sentence says what was wrong.
    expect(reply.text).toContain("asha@work");
    expect(reply.text).toContain("email");
  });

  it("keeps another valid number to call, without changing who they are", async () => {
    const chat = await newChat();
    const { saved } = await turn(chat, "call me on 91234 56789 instead", {
      details: { phone: "91234 56789" },
      reply: "Sure!",
    });
    expect(saved).toMatchObject({
      phone: "+919876543210",
      preferredPhone: "+919123456789",
    });
  });
});

describe("a lead", () => {
  it("is created from one message that has everything, and read back by a second call", async () => {
    const chat = await newChat();
    const { result, saved, requests, reply } = await turn(
      chat,
      "Asha Verma, asha@example.com, 3 years, accountant, want data analytics",
      everything,
      readBack
    );
    expect(result).toEqual({ status: "replied", more: false });
    expect(requests.map(({ purpose }) => purpose)).toEqual([
      "understand",
      "write_reply",
    ]);
    expect(reply.text).toBe(readBack.reply);
    expect(await listLeads()).toMatchObject([
      {
        ...asha,
        phone: "+919876543210",
        program: "Data Analytics",
        conversationId: chat,
        messageId: saved.messages[0].id,
      },
    ]);
    expect(saved.decisions[0]).toMatchObject({
      outcome: "replied",
      done: { lead: { status: "created", program: "Data Analytics" } },
    });
    expect(saved.decisions[0].calls).toHaveLength(2);
  });

  it("is completed by the last of several messages", async () => {
    const chat = await newChat();
    await turn(chat, "how can i join data analytics?", {
      wantsProgram: "Data Analytics",
      reply: "What's your name and email?",
    });
    await turn(chat, "Asha Verma asha@example.com", {
      details: { name: asha.name, email: asha.email },
      reply: "What do you do, and for how long?",
    });
    expect(await listLeads()).toEqual([]);
    const { saved } = await turn(
      chat,
      "accountant, 3 years",
      {
        details: { yearsOfExperience: 3, currentRole: "Accountant" },
        reply: "Ok",
      },
      readBack
    );
    const last = saved.messages.findLast(({ sender }) => sender === "contact");
    expect(await listLeads()).toMatchObject([{ ...asha, messageId: last!.id }]);
  });

  it.each(["name", "email", "yearsOfExperience", "currentRole"] as const)(
    "isn't created without %s",
    async (missing) => {
      const chat = await newChat();
      const { requests } = await turn(chat, "I want to join data analytics", {
        ...everything,
        details: { ...asha, [missing]: null },
      });
      expect(await listLeads()).toEqual([]);
      expect(requests).toHaveLength(1);
    }
  );

  it("isn't created when they only ask about a program", async () => {
    const chat = await newChat();
    await turn(chat, "how long is data analytics?", {
      ...everything,
      wantsProgram: null,
    });
    expect(await listLeads()).toEqual([]);
  });

  it("isn't created with an email that isn't valid", async () => {
    const chat = await newChat();
    await turn(
      chat,
      "everything",
      { ...everything, details: { ...asha, email: "asha@gmail" } },
      { reply: "Could you check your email?" }
    );
    expect(await listLeads()).toEqual([]);
  });

  it("accepts a fresher with zero years", async () => {
    const chat = await newChat();
    await turn(
      chat,
      "fresher",
      {
        ...everything,
        details: { ...asha, yearsOfExperience: 0, currentRole: "Fresher" },
      },
      {
        reply: readBack.reply
          .replace("3 years", "0 years")
          .replace("Accountant", "Fresher"),
      }
    );
    expect(await listLeads()).toMatchObject([
      { yearsOfExperience: 0, currentRole: "Fresher" },
    ]);
  });

  it("shows the number they asked to be called on", async () => {
    const chat = await newChat();
    const { reply } = await turn(
      chat,
      "everything, call 91234 56789",
      { ...everything, details: { ...asha, phone: "+91 91234-56789" } },
      "timeout",
      "timeout"
    );
    expect(await listLeads()).toMatchObject([{ phone: "+919123456789" }]);
    expect(reply.text).toContain("91234 56789");
  });

  it("is created straight away for a returning visitor whose details we have", async () => {
    await turn(await newChat(), "Asha Verma...", {
      details: asha,
      reply: "Thanks!",
    });
    const later = await newChat();
    await turn(
      later,
      "I want to join data analytics",
      { wantsProgram: "Data Analytics", reply: "Great!" },
      readBack
    );
    expect(await listLeads()).toMatchObject([
      { ...asha, conversationId: later },
    ]);
  });

  it("isn't created twice for a program. The bot knows the team has their details", async () => {
    await turn(await newChat(), "everything", everything, readBack);
    const later = await newChat();
    const { requests } = await turn(later, "I want data analytics", {
      wantsProgram: "Data Analytics",
      reply: "The team already has your details for it.",
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].messages[0].content).toContain(
      "The team already has their details for: Data Analytics"
    );
    // The team will call about that one, so a call is offered only for the other.
    expect(requests[0].messages[0].content).toContain(
      "can only be about Product Management."
    );
    expect(await listLeads()).toHaveLength(1);
  });

  it("can be created for a second program", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    await turn(
      chat,
      "also product management",
      { wantsProgram: "Product Management", reply: "Ok" },
      { reply: readBack.reply.replace("Data Analytics", "Product Management") }
    );
    expect((await listLeads()).map(({ program }) => program).sort()).toEqual([
      "Data Analytics",
      "Product Management",
    ]);
  });

  it("points to the message with the details, not to small talk after it", async () => {
    const chat = await newChat();
    const id = await say(chat, "Asha Verma, asha@example.com, accountant, 3y");
    await turn(chat, "lol thanks", everything, readBack);
    expect(await listLeads()).toMatchObject([{ messageId: id }]);
  });

  it("is created once by two chats that finish at the same moment", async () => {
    const chats = [await newChat(), await newChat()];
    for (const chat of chats) await say(chat, "everything");
    // Neither call ends before both chats have loaded, and seen no lead.
    let loaded = 0;
    let bothLoaded = () => {};
    const both = new Promise<void>((done) => (bothLoaded = done));
    const results = await Promise.all(
      chats.map((chat) =>
        replyTo(
          chat,
          meanwhile(fakeLlm(everything, readBack).llm, () => {
            if (++loaded === 2) bothLoaded();
            return both;
          })
        )
      )
    );
    expect(results.every(({ status }) => status === "replied")).toBe(true);
    expect(await listLeads()).toHaveLength(1);
    const done = await Promise.all(
      chats.map(async (id) => (await readConversation(id))!.decisions[0].done)
    );
    expect(done.map((each) => each?.lead?.status).sort()).toEqual([
      "already_there",
      "created",
    ]);
  });

  it("is completed by two chats that each bring a part at the same moment", async () => {
    const chats = [await newChat(), await newChat()];
    for (const chat of chats) await say(chat, "a part");
    const parts = [
      { name: asha.name, email: asha.email },
      { yearsOfExperience: 3, currentRole: "Accountant" },
    ];
    let loaded = 0;
    let bothLoaded = () => {};
    const both = new Promise<void>((done) => (bothLoaded = done));
    await Promise.all(
      chats.map((chat, i) =>
        replyTo(
          chat,
          meanwhile(
            fakeLlm({ ...everything, details: parts[i] }, readBack).llm,
            () => {
              if (++loaded === 2) bothLoaded();
              return both;
            }
          )
        )
      )
    );
    expect(await listLeads()).toMatchObject([asha]);
  });
});

describe("interest in a program", () => {
  it("can be withdrawn, so details given later create no lead", async () => {
    const chat = await newChat();
    await turn(chat, "I want to join data analytics", {
      wantsProgram: "Data Analytics",
      reply: "What's your name and email?",
    });
    await turn(chat, "forget it, don't call me", {
      noLongerInterested: true,
      reply: "No problem!",
    });
    await turn(chat, "Asha, accountant... is product management live?", {
      details: asha,
      reply: "Yes, on weekends.",
    });
    expect(await listLeads()).toEqual([]);
  });
});

describe("the reply after a lead is created", () => {
  const noEmail = readBack.reply.replace("Email: asha@example.com\n", "");
  it.each([
    ["fails", ["timeout", "timeout"] as const],
    ["leaves out the email", [{ reply: noEmail }, { reply: noEmail }] as const],
  ])("is a fixed sentence when the second call %s", async (_, answers) => {
    const chat = await newChat();
    const { result, saved, reply } = await turn(
      chat,
      "everything",
      everything,
      ...answers
    );
    expect(result).toEqual({ status: "replied", more: false });
    // One detail on each line, so a mistake is easy to spot.
    expect(reply.text.split("\n")).toEqual(
      expect.arrayContaining([
        "Name: Asha Verma",
        "Email: asha@example.com",
        "Phone: +91 98765 43210",
        "Experience: 3 years",
        "Role: Accountant",
      ])
    );
    expect(reply.text).toContain("Data Analytics");
    expect(await listLeads()).toHaveLength(1);
    // Three calls is the most, retries included.
    expect(saved.decisions[0].calls.map(({ outcome }) => outcome)).toHaveLength(
      3
    );
    expect(saved.messages[0].decisionId).not.toBeNull();
  });

  it("is a fixed sentence when the key runs out of credit in between", async () => {
    const chat = await newChat();
    const { result, reply } = await turn(
      chat,
      "everything",
      everything,
      "out_of_credit"
    );
    expect(result.status).toBe("replied");
    expect(reply.text).toContain("asha@example.com");
  });

  it("gets no retry if understanding already used it", async () => {
    const chat = await newChat();
    const { saved, reply } = await turn(
      chat,
      "everything",
      "timeout",
      everything,
      "timeout"
    );
    expect(saved.decisions[0].calls).toHaveLength(3);
    expect(reply.text).toContain("asha@example.com");
  });
});

describe("a second reply with a wrong detail, or all of them on one line", () => {
  it.each([
    readBack.reply.replace("3 years", "9 years"),
    readBack.reply.replace("Accountant", "Engineer"),
    readBack.reply.replaceAll("\n", " "),
  ])("isn't sent after a lead is created: %s", async (untrue) => {
    const chat = await newChat();
    const { reply } = await turn(
      chat,
      "everything",
      everything,
      { reply: untrue },
      { reply: untrue }
    );
    expect(reply.text).not.toBe(untrue);
    expect(reply.text).toContain("3 years");
  });
});

describe("a reply that outlives its busy mark", () => {
  it("saves no detail and no lead", async () => {
    const chat = await newChat();
    await say(chat, "everything");
    const { llm } = fakeLlm(everything);
    expect(await replyTo(chat, meanwhile(llm, letTheMarkExpire))).toEqual({
      status: "busy",
    });
    expect(await listLeads()).toEqual([]);
    expect(await readConversation(chat)).toMatchObject({ name: null });
  });

  it("keeps a lead it had already created, but doesn't send its reply", async () => {
    const chat = await newChat();
    await say(chat, "everything");
    const { llm } = fakeLlm(everything, readBack);
    let calls = 0;
    const result = await replyTo(
      chat,
      meanwhile(llm, async () => {
        if (++calls === 2) await letTheMarkExpire();
      })
    );
    expect(result).toEqual({ status: "busy" });
    expect(await listLeads()).toHaveLength(1);
    // Still unanswered, so the next reply covers it and knows about the lead.
    expect((await readConversation(chat))!.messages).toMatchObject([
      { text: "everything", decisionId: null },
    ]);

    // The person hasn't heard about the lead yet, so it is still read back.
    const next = fakeLlm(everything, readBack);
    await replyTo(chat, next.llm);
    const saved = (await readConversation(chat))!;
    expect(saved.messages.at(-1)).toMatchObject({
      text: readBack.reply,
      choices: [expect.any(String), expect.any(String)],
    });
    expect(await listLeads()).toHaveLength(1);
  });
});

describe("choices for a screen to offer", () => {
  it("come with the reply that asks which program, and typing works too", async () => {
    const chat = await newChat();
    const { reply } = await turn(chat, "okay how can i join?", {
      asksWhichProgram: true,
      reply: "Which program would you like to join?",
    });
    expect(reply.choices).toEqual(["Data Analytics", "Product Management"]);

    const { reply: next } = await turn(chat, "the data one", {
      wantsProgram: "Data Analytics",
      reply: "Good choice! What's your name and email?",
    });
    expect(next.choices).toBeNull();
  });

  it("come when someone wants to join but no program is known yet, even if the question wasn't marked", async () => {
    const chat = await newChat();
    const { reply } = await turn(chat, "Explore programs", {
      needs: ["interested_in_program"],
      reply: "Which would you like to explore?",
    });
    expect(reply.choices).toEqual(["Data Analytics", "Product Management"]);
  });

  it("are shown to the LLM after the reply that offered them, so a click reads as an answer", async () => {
    const chat = await newChat();
    await turn(chat, "how can I join?", {
      needs: ["interested_in_program"],
      reply: "Our team calls the people who want to join.",
    });
    const { requests } = await turn(
      chat,
      "Data Analytics",
      { wantsProgram: "Data Analytics", reply: "" },
      { reply: "Could you share your name and email?" }
    );
    const read = (request: (typeof requests)[number]) =>
      request.messages.slice(1).map(({ role, content }) => [role, content]);
    for (const request of requests) {
      expect(read(request).slice(0, 3)).toEqual([
        ["user", "how can I join?"],
        ["assistant", "Our team calls the people who want to join."],
        [
          "system",
          'Under that reply, the screen offered these buttons, which ask them to pick one: "Data Analytics", "Product Management".',
        ],
      ]);
    }
  });

  it("don't come when the program they want is already known", async () => {
    const chat = await newChat();
    await turn(chat, "I want to join data analytics", {
      needs: ["interested_in_program"],
      wantsProgram: "Data Analytics",
      reply: "What's your name and email?",
    });
    const { reply } = await turn(chat, "how do I join?", {
      needs: ["interested_in_program"],
      reply: "What's your name and email?",
    });
    expect(reply.choices).toBeNull();
  });

  it("don't come with a rewritten reply that asks something else", async () => {
    const chat = await newChat();
    const { reply } = await turn(
      chat,
      "how do i join? asha@gmail",
      {
        details: { email: "asha@gmail" },
        asksWhichProgram: true,
        reply: "Which program?",
      },
      { reply: "That email looks incomplete. Could you send it again?" }
    );
    expect(reply.choices).toBeNull();
  });
});

describe("the time for a call", () => {
  // Wed 16 Dec 2026, in India.
  const at = (time: string, day = 16) =>
    vi.useFakeTimers({
      now: new Date(`2026-12-${day}T${time}:00+05:30`),
      toFake: ["Date"],
    });
  afterEach(() => void vi.useRealTimers());

  it.each([
    [
      "09:00",
      ["Wed 16 Dec, 11 AM–1 PM", "Wed 16 Dec, 1–6 PM"],
      "today 11 AM–1 PM or today 1–6 PM",
    ],
    [
      "11:30",
      ["Wed 16 Dec, 1–6 PM", "Thu 17 Dec, 11 AM–1 PM"],
      "today 1–6 PM or tomorrow 11 AM–1 PM",
    ],
    [
      "17:00",
      ["Thu 17 Dec, 11 AM–1 PM", "Thu 17 Dec, 1–6 PM"],
      "tomorrow 11 AM–1 PM or tomorrow 1–6 PM",
    ],
    [
      "00:30",
      ["Wed 16 Dec, 11 AM–1 PM", "Wed 16 Dec, 1–6 PM"],
      "today 11 AM–1 PM or today 1–6 PM",
    ],
  ])(
    "is asked for with the next two slots (at %s)",
    async (time, slots, said) => {
      at(time);
      const { reply, requests } = await turn(
        await newChat(),
        "everything",
        everything,
        readBack
      );
      expect(reply.choices).toEqual(slots);
      expect(requests[1].messages[0].content).toContain(said);
      expect(await listLeads()).toMatchObject([{ callTime: null }]);
    }
  );

  it("goes on the lead, and the reply says what was noted", async () => {
    at("11:30");
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    const { requests, reply } = await turn(
      chat,
      "tomorrow 11-1 works",
      { callTime: "Thu 17 Dec, 11 AM–1 PM", reply: "Okay!" },
      "timeout",
      "timeout"
    );
    expect(requests[1].purpose).toBe("write_reply");
    expect(reply.text).toContain("Thu 17 Dec, 11 AM–1 PM");
    expect(reply.choices).toBeNull();
    expect(await listLeads()).toMatchObject([
      { callTime: "Thu 17 Dec, 11 AM–1 PM" },
    ]);
  });

  it("isn't noted again when the LLM repeats it", async () => {
    const callTime = "Fri 18 Dec, after 7 PM";
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    await turn(
      chat,
      "friday after 7",
      { callTime, reply: "Okay!" },
      { reply: `I've noted ${callTime}.` }
    );
    const { requests, reply } = await turn(chat, "thanks, is it recorded?", {
      callTime,
      reply: "Yes, it is.",
    });
    expect(requests).toHaveLength(1);
    expect(reply.text).toBe("Yes, it is.");
  });

  it("can be in their own words, and can be changed later", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    for (const callTime of ["Fri 18 Dec, after 7 PM", "Mon 21 Dec, 10 AM"]) {
      await turn(
        chat,
        callTime,
        { callTime, reply: "Okay!" },
        { reply: `I've noted ${callTime}.` }
      );
      expect(await listLeads()).toMatchObject([{ callTime }]);
    }
  });

  it("is refused once it has passed, and the next two are offered", async () => {
    at("11:30");
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    at("19:00");
    const { reply } = await turn(
      chat,
      "Wed 16 Dec, 1–6 PM",
      { callTime: "Wed 16 Dec, 1–6 PM", reply: "Okay!" },
      "timeout",
      "timeout"
    );
    expect(reply.text).toContain("passed");
    expect(reply.choices).toEqual([
      "Thu 17 Dec, 11 AM–1 PM",
      "Thu 17 Dec, 1–6 PM",
    ]);
    expect(await listLeads()).toMatchObject([{ callTime: null }]);
  });

  it.each(["Wed 16 Dec, 1–6 PM", "Wed 16 Dec, after 7 PM"])(
    "isn't used once it has passed before the lead is complete (%s)",
    async (callTime) => {
      at("11:30");
      const chat = await newChat();
      await turn(chat, "call me today about data analytics", {
        wantsProgram: "Data Analytics",
        callTime,
        reply: "Sure! What's your name and email?",
      });
      at("10:00", 18);
      const { reply } = await turn(
        chat,
        "Asha...",
        { details: asha, reply: "Ok" },
        "timeout",
        "timeout"
      );
      expect(await listLeads()).toMatchObject([{ callTime: null }]);
      expect(reply.text).not.toContain("16 Dec");
      expect(reply.choices).toHaveLength(2);
    }
  );

  it("can go back to an earlier choice after another chat changed it", async () => {
    const [friday, monday] = ["Fri 18 Dec, after 7 PM", "Mon 21 Dec, 10 AM"];
    const [one, two] = [await newChat(), await newChat()];
    await turn(one, "everything", everything, readBack);
    for (const [chat, callTime] of [
      [one, friday],
      [two, monday],
      [one, friday],
    ] as const) {
      await turn(
        chat,
        callTime,
        { callTime, reply: "Okay!" },
        { reply: `I've noted ${callTime}.` }
      );
      expect(await listLeads()).toMatchObject([{ callTime }]);
    }
  });

  it("may be written with 'to' by the second call", async () => {
    at("11:30");
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    const said = "Noted: Thu 17 Dec, 11 AM to 1 PM.";
    const { reply } = await turn(
      chat,
      "tomorrow 11-1",
      { callTime: "Thu 17 Dec, 11 AM–1 PM", reply: "Okay!" },
      { reply: said }
    );
    expect(reply.text).toBe(said);
  });

  it("isn't asked for if they gave it before the lead was complete", async () => {
    const chat = await newChat();
    await turn(chat, "call me friday after 7 about data analytics", {
      wantsProgram: "Data Analytics",
      callTime: "Fri 18 Dec, after 7 PM",
      reply: "Sure! What's your name and email?",
    });
    const { reply, requests } = await turn(
      chat,
      "Asha...",
      { details: asha, reply: "Ok" },
      readBack
    );
    expect(await listLeads()).toMatchObject([
      { callTime: "Fri 18 Dec, after 7 PM" },
    ]);
    expect(reply.choices).toBeNull();
    expect(requests[1].messages[0].content).toContain("Fri 18 Dec, after 7 PM");
  });

  it("can be set in a later chat", async () => {
    await turn(await newChat(), "everything", everything, readBack);
    const callTime = "Fri 18 Dec, after 7 PM";
    await turn(
      await newChat(),
      "please call me friday after 7",
      { callTime, reply: "Okay!" },
      { reply: `I've noted ${callTime}.` }
    );
    expect(await listLeads()).toMatchObject([{ callTime }]);
  });

  it("never holds back a lead when they ignore the question", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    const { requests, reply } = await turn(chat, "is it live?", {
      reply: "Yes, on weekends.",
    });
    expect(requests).toHaveLength(1);
    expect(reply.choices).toBeNull();
    expect(await listLeads()).toMatchObject([{ callTime: null }]);
  });
});

describe("someone who asks not to be called", () => {
  const optsOut = {
    optsOut: true,
    noLongerInterested: true,
    reply: "No problem!",
  };
  /** Asking not to be called is something to state, so the second call does. */
  const wontCall = { reply: "Got it, the team won't call you." };

  it("has their lead marked, and is offered no call after that", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    expect(await listLeads()).toMatchObject([{ optedOutAt: null }]);

    await turn(chat, "please don't call me", optsOut, wontCall);
    expect(await listLeads()).toMatchObject([
      { name: "Asha Verma", optedOutAt: expect.any(Date) },
    ]);

    const later = await newChat();
    const { reply } = await turn(later, "is product management live?", {
      needs: ["program_question"],
      programs: ["Product Management"],
      detailsQuestion: "Would you like a call about it?",
      reply: "Yes, on weekends.",
    });
    expect(reply.text).toBe("Yes, on weekends.");
    expect(await listLeads()).toMatchObject([{ optedOutAt: expect.any(Date) }]);
  });

  it("hears that the team won't call, and that it has their email", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    await turn(
      chat,
      "tomorrow 5 pm",
      { callTime: "Thu 17 Dec, 5 PM", reply: "" },
      {
        reply: "Noted Thu 17 Dec, 5 PM.",
      }
    );
    const { requests, reply } = await turn(
      chat,
      "don't call me, just email me the details",
      optsOut,
      "timeout",
      "timeout"
    );
    const told = requests[1].messages[0].content;
    expect(told).toContain("won't call them");
    expect(told).toContain("asha@example.com");
    expect(reply.text).toBe(
      "Got it, the team won't call you. They have your email and will reach you there."
    );
    expect(reply.choices).toBeNull();
  });

  it("gets no draft answer about being written to, which only our code can answer", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    const { requests } = await turn(
      chat,
      "don't call me, just email me the details",
      {
        ...optsOut,
        needs: ["interested_in_program"],
        answers: "I'm a chat bot, so I can't email you.",
      },
      wontCall
    );
    expect(requests[1].messages[0].content).not.toContain("can't email");
  });

  it("still gets the answer to a question asked along with it", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    const { requests } = await turn(
      chat,
      "don't call me. is it live?",
      {
        ...optsOut,
        needs: ["small_talk", "program_question"],
        answers: "Yes, the classes are live on weekends.",
      },
      wontCall
    );
    expect(requests[1].messages[0].content).toContain(
      "Yes, the classes are live on weekends."
    );
  });

  it("still gets the answer to a problem raised along with it", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    const { requests } = await turn(
      chat,
      "don't call me. and when is my next class?",
      {
        ...optsOut,
        needs: ["small_talk", "problem"],
        answers: "The support team can tell you when your next class is.",
      },
      wontCall
    );
    expect(requests[1].messages[0].content).toContain(
      "The support team can tell you when your next class is."
    );
  });

  it("is asked for no details when they want to join but not be called", async () => {
    const { requests, reply } = await turn(
      await newChat(),
      "I want to join data analytics, but don't call me",
      {
        needs: ["interested_in_program"],
        programs: ["Data Analytics"],
        wantsProgram: "Data Analytics",
        optsOut: true,
        detailsQuestion: "Could you share your name and email?",
        reply: "",
      },
      "timeout",
      "timeout"
    );
    const told = requests[1].messages[0].content;
    expect(told).not.toContain("needs a few details");
    expect(told).toContain(
      "Nobody can email them: the team only calls, and you can answer their questions here."
    );
    expect(reply.text).toBe(
      "Got it, the team won't call you. Nobody can email you from here, but I can answer your questions in this chat."
    );
    expect(reply.text).not.toContain("Could you share");
  });

  it("can be called again once they ask to join", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    await turn(chat, "please don't call me", optsOut, wontCall);
    await turn(await newChat(), "ok I do want to join data analytics", {
      wantsProgram: "Data Analytics",
      reply: "The team already has your details for it.",
    });
    expect(await listLeads()).toMatchObject([{ optedOutAt: null }]);
  });

  it("is promised no call when they join anyway", async () => {
    const { requests, reply, saved } = await turn(
      await newChat(),
      "everything, but email me, don't call",
      { ...everything, optsOut: true },
      readBack
    );
    const told = requests[1].messages[0].content;
    expect(told).toContain("They asked not to be called");
    expect(told).toContain("their details for the Data Analytics program");
    expect(told).not.toContain("will call them");
    expect(told).not.toContain("Which time for the call");
    expect(reply.choices).toBeNull();
    expect(saved.decisions[0].done!.optedOut).toBe("now");
    expect(await listLeads()).toMatchObject([{ optedOutAt: expect.any(Date) }]);
  });

  it("hears that it was noted when something else happened too", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    const { requests } = await turn(
      chat,
      "don't call me, email asha.v@example.com",
      { ...optsOut, details: { email: "asha.v@example.com" } },
      { reply: "We won't call. Your email is now asha.v@example.com." }
    );
    expect(requests[1].messages[0].content).toContain(
      "They asked not to be called"
    );
  });

  it("can be called again once they name a time for it", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    await turn(chat, "please don't call me", optsOut, wontCall);
    await turn(
      chat,
      "ok, any time is fine",
      { callTime: "Any time", reply: "Great!" },
      { reply: "Noted: any time." }
    );
    expect(await listLeads()).toMatchObject([
      { optedOutAt: null, callTime: "Any time" },
    ]);
  });

  it("isn't someone who only says maybe later", async () => {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    await turn(chat, "maybe later", { reply: "Sure, whenever you like." });
    expect(await listLeads()).toMatchObject([{ optedOutAt: null }]);
  });
});

describe("a detail corrected after the lead exists", () => {
  const newEmail = {
    details: { email: "asha.v@example.com" },
    reply: "Thanks!",
  };

  async function chatWithLead() {
    const chat = await newChat();
    await turn(chat, "everything", everything, readBack);
    return chat;
  }

  it("shows on the lead, and the reply says what it is now", async () => {
    const { requests, reply } = await turn(
      await chatWithLead(),
      "my email is asha.v@example.com",
      newEmail,
      { reply: "Done, your email is now asha.v@example.com." }
    );
    expect(requests[1].messages[0].content).toContain("asha.v@example.com");
    expect(reply.text).toBe("Done, your email is now asha.v@example.com.");
    expect(await listLeads()).toMatchObject([{ email: "asha.v@example.com" }]);
  });

  it("is stated by a fixed sentence if the second call leaves it out", async () => {
    const { reply } = await turn(
      await chatWithLead(),
      "call me on 91234 56789, and it's 4 years",
      { details: { phone: "91234 56789", yearsOfExperience: 4 }, reply: "Ok" },
      { reply: "Done, I've changed that." },
      { reply: "Done, I've changed that." }
    );
    expect(reply.text).toContain("phone number is now +91 91234 56789");
    expect(reply.text).toContain("years of experience is now 4");
  });

  it("needs no second call if it is what we already have", async () => {
    const { requests } = await turn(
      await chatWithLead(),
      "asha@example.com, right?",
      { details: { email: "asha@example.com" }, reply: "Yes, that's right." }
    );
    expect(requests).toHaveLength(1);
  });

  it("needs no second call before there is a lead", async () => {
    const chat = await newChat();
    await turn(chat, "I'm Asha", { details: { name: "Asha" }, reply: "Hi!" });
    const { requests } = await turn(chat, "Asha Verma, actually", {
      details: { name: "Asha Verma" },
      reply: "Thanks, Asha!",
    });
    expect(requests).toHaveLength(1);
  });
});
