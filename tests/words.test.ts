import { describe, expect, it } from "vitest";
import type { Done } from "@/bot/save";
import {
  chatTotals,
  costInWords,
  doneInWords,
  droppedInWords,
  groupLeads,
  groupTickets,
  missingInWords,
  readAlongStatus,
  recordedInWords,
  splitReadBack,
  ticketTitle,
  understoodInWords,
} from "@/components/words";
import { nothing } from "./helpers";

const done: Done = {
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

describe("what the bot understood", () => {
  it("says what they want and which details they gave", () => {
    expect(
      understoodInWords({
        ...nothing,
        needs: ["interested_in_program"],
        wantsProgram: "Data Analytics",
        details: {
          ...nothing.details,
          yearsOfExperience: 3,
          currentRole: "Accountant",
        },
      })
    ).toBe("Wants to join Data Analytics. Gave their experience and role.");
  });

  it("names the programs asked about and the problems", () => {
    expect(
      understoodInWords({
        ...nothing,
        needs: ["problem", "program_question"],
        programs: ["Product Management"],
        issues: [
          {
            ticket: "new",
            category: "Login",
            summary: "Can't log in",
            saysWhatIsBroken: true,
          },
        ],
      })
    ).toBe("Has a login problem. Asked about Product Management.");
  });

  it("says when it understood nothing it could use", () => {
    expect(understoodInWords(null)).toBe("Nothing it could use.");
    expect(understoodInWords({ ...nothing, needs: ["greeting"] })).toBe(
      "Said hello."
    );
  });
});

describe("what the bot did", () => {
  it("lists what was saved and created", () => {
    expect(
      doneInWords({
        ...done,
        saved: ["currentRole", "yearsOfExperience"],
        lead: {
          status: "created",
          program: "Data Analytics",
          name: "Meera Iyer",
          email: "meera@example.com",
          phone: "+91 98765 43210",
          yearsOfExperience: 3,
          currentRole: "Accountant",
          callTime: null,
        },
        tickets: [
          { number: "T-1001", status: "created", summary: "x" },
          { number: "T-1002", status: "updated", summary: "y" },
        ],
      })
    ).toEqual([
      "Saved role and experience",
      "Created a lead for Data Analytics",
      "Created ticket T-1001",
      "Added to ticket T-1002",
    ]);
  });

  it("says when it only answered", () => {
    expect(doneInWords(done)).toEqual(["Answered, nothing to save"]);
    expect(doneInWords(null)).toEqual(["Nothing was saved"]);
  });

  it("notes a call time, a refused detail and a wish not to be called", () => {
    expect(
      doneInWords({
        ...done,
        callTime: "Thu 17 Dec, 1–6 PM",
        rejected: [{ detail: "email", written: "meera@gmial" }],
        optedOut: "now",
      })
    ).toEqual([
      "Didn't save the email “meera@gmial”: it isn't valid",
      "Noted the call time: Thu 17 Dec, 1–6 PM",
      "Noted they don't want to be called",
    ]);
  });

  it("notes a no to a nudge, also with a wish not to be called", () => {
    expect(doneInWords({ ...done, saidNoToNudge: true })).toEqual([
      "Noted they said no to the nudge",
    ]);
    expect(
      doneInWords({ ...done, saidNoToNudge: true, optedOut: "now" })
    ).toEqual([
      "Noted they don't want to be called",
      "Noted they said no to the nudge",
    ]);
  });
});

describe("the read-back of a new lead", () => {
  const lead = {
    status: "created" as const,
    program: "Data Analytics",
    name: "Meera Iyer",
    email: "meera@example.com",
    phone: "+91 98765 43210",
    yearsOfExperience: 3,
    currentRole: "Accountant",
    callTime: null,
  };

  it("is taken out of the reply, so a card can show it", () => {
    const text = `The team now has your details.

Name: Meera Iyer
Email: meera@example.com
Phone: +91 98765 43210
Experience: 3 years
Role: Accountant

Which time suits you?`;
    expect(splitReadBack(text, lead)).toEqual({
      before: "The team now has your details.",
      after: "Which time suits you?",
    });
  });

  it("stays in the reply when its lines aren't all there", () => {
    expect(splitReadBack("Name: Meera Iyer\nThanks!", lead)).toBeNull();
  });
});

it("names a ticket for the person, never with the team's summary", () => {
  expect(ticketTitle("Payment")).toBe("Payment problem");
  expect(ticketTitle("Login")).toBe("Login problem");
  expect(ticketTitle("Other")).toBe("Support request");
});

it("says what an unfinished person hasn't given", () => {
  expect(missingInWords(["email", "currentRole"])).toBe("No email or role");
  expect(missingInWords(["email", "yearsOfExperience", "currentRole"])).toBe(
    "No email, experience or role"
  );
});

it("adds up the cost, calls and time of a whole chat", () => {
  const call = (costUsd: number | null, durationMs: number) => ({
    costUsd,
    durationMs,
  });
  expect(
    chatTotals([
      { calls: [call(0.00059, 4662)] },
      { calls: [call(0.00015, 3146), call(null, 5221)] },
    ])
  ).toEqual({ costUsd: 0.00074, calls: 3, durationMs: 13029 });
  expect(costInWords(0.00074)).toBe("0.074 US cents");
  expect(costInWords(0)).toBe("no cost");
});

describe("groups on the Leads and Tickets pages", () => {
  it("puts leads under their picked time, then ready to call", () => {
    const lead = (id: number, callTime: string | null) => ({ id, callTime });
    expect(
      groupLeads([
        lead(4, null),
        lead(3, "Fri 18 Dec, 11 AM–1 PM"),
        lead(2, null),
        lead(1, "Fri 18 Dec, 11 AM–1 PM"),
      ])
    ).toEqual([
      {
        callTime: "Fri 18 Dec, 11 AM–1 PM",
        leads: [
          lead(3, "Fri 18 Dec, 11 AM–1 PM"),
          lead(1, "Fri 18 Dec, 11 AM–1 PM"),
        ],
      },
      { callTime: null, leads: [lead(4, null), lead(2, null)] },
    ]);
  });

  it("groups tickets by kind, the kind with the newest ticket first", () => {
    const ticket = (id: number, category: string) => ({ id, category });
    expect(
      groupTickets([
        ticket(5, "Payment"),
        ticket(4, "Login"),
        ticket(3, "Payment"),
      ]).map(({ category, tickets }) => [category, tickets.length])
    ).toEqual([
      ["Payment", 2],
      ["Login", 1],
    ]);
  });
});

it("says what stays of a reply the team's takeover dropped", () => {
  expect(droppedInWords(null)).toEqual(["Sent no reply: the team took over"]);
  // It asked for more details too, but nobody saw that.
  expect(
    droppedInWords({
      saved: ["name"],
      tickets: [
        { number: "T-1001", status: "created", summary: "Can't log in" },
      ],
      asks: ["enrolled_with"],
      addsDetailsQuestion: true,
    })
  ).toEqual([
    "Saved name",
    "Created ticket T-1001",
    "Sent no reply: the team took over",
  ]);
  expect(droppedInWords({})).toEqual(["Sent no reply: the team took over"]);
});

describe("what reading along saved", () => {
  const vague = {
    ticket: "new",
    category: "Other" as const,
    summary: "Something isn't working",
    saysWhatIsBroken: false,
  };

  it("lists what was saved, and never says it answered", () => {
    expect(recordedInWords(nothing, { ...done, saved: ["email"] })).toEqual([
      "Saved email",
    ]);
    expect(recordedInWords(nothing, done)).toEqual(["Nothing to save"]);
  });

  it("says a detail that isn't valid wasn't saved", () => {
    expect(
      recordedInWords(nothing, {
        ...done,
        rejected: [{ detail: "email", written: "meera@gmial" }],
      })
    ).toEqual(["Didn't save the email “meera@gmial”: it isn't valid"]);
  });

  it("says why a vague problem made no ticket", () => {
    expect(recordedInWords({ ...nothing, issues: [vague] }, done)).toEqual([
      "Made no ticket: what's wrong isn't clear yet",
    ]);
  });

  it("says nothing of the kind when it went on a ticket", () => {
    const tickets = [
      { number: "T-1001", status: "updated" as const, summary: "Can't log in" },
    ];
    expect(
      recordedInWords(
        { ...nothing, issues: [{ ...vague, ticket: "T-1001" }] },
        { ...done, tickets }
      )
    ).toEqual(["Added to ticket T-1001"]);
  });

  it("has nothing for messages the LLM wouldn't read", () => {
    expect(recordedInWords(null, null)).toEqual(["Nothing was saved"]);
  });
});

describe("whether the LLM reads along", () => {
  const chat = {
    withTeam: true,
    isToRead: true,
    hasKey: true,
    isReading: false,
    problem: null,
  };

  it("asks for a key while the team has the chat, and for what is unread later", () => {
    const noKey = {
      text: "Nothing they write is read or saved: that needs your OpenRouter key.",
      action: "add_key",
      isProblem: true,
    };
    expect(readAlongStatus({ ...chat, hasKey: false })).toEqual(noKey);
    expect(
      readAlongStatus({ ...chat, hasKey: false, isToRead: false })
    ).toEqual(noKey);
    expect(
      readAlongStatus({ ...chat, hasKey: false, withTeam: false })
    ).toEqual({
      ...noKey,
      text: "Some of what they told the team isn't read or saved yet: that needs your OpenRouter key.",
    });
  });

  it("says why a reading failed, and offers another", () => {
    expect(
      readAlongStatus({ ...chat, problem: "The AI service took too long." })
    ).toEqual({
      text: "Couldn't read their latest messages. The AI service took too long.",
      action: "try_again",
      isProblem: true,
    });
  });

  it("says when it is reading, will read, or has read it all", () => {
    const text = (change: Partial<typeof chat>) =>
      readAlongStatus({ ...chat, ...change })?.text;
    expect(text({ isReading: true })).toBe("Reading their latest messages…");
    expect(text({})).toBe(
      "New messages. They are read once it's quiet for 5 seconds."
    );
    expect(text({ isToRead: false })).toBe(
      "The LLM reads along and saves what they tell you. It can misread, so check it here."
    );
  });

  it("says nothing once the bot has the chat and all is read", () => {
    expect(
      readAlongStatus({ ...chat, withTeam: false, isToRead: false })
    ).toBeNull();
    expect(
      readAlongStatus({
        ...chat,
        withTeam: false,
        isToRead: false,
        hasKey: false,
      })
    ).toBeNull();
  });
});
