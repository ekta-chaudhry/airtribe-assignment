import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { LlmOutcome } from "@/llm";
import type { Asked } from "@/bot/decide";
import type { VagueIssue } from "@/bot/decide-tickets";
import type { Done } from "@/bot/save";
import type { Category, Understanding } from "@/bot/understand";

const id = () =>
  bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const programs = pgTable("programs", {
  id: id(),
  name: text().notNull().unique(),
  summary: text().notNull(),
  source: text().notNull(),
  /** The day the summary was checked against its source. */
  checkedOn: date("checked_on").notNull(),
});

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    /** Always in the international format, such as +919876543210. */
    phone: text().notNull().unique(),
    /** Another number to call them on. It doesn't change who they are. */
    preferredPhone: text("preferred_phone"),
    name: text(),
    email: text(),
    yearsOfExperience: numeric("years_of_experience", {
      precision: 3,
      scale: 1,
      mode: "number",
    }),
    // current_role is a reserved word in Postgres.
    currentRole: text("job_role"),
    enrolledProgramId: bigint("enrolled_program_id", {
      mode: "number",
    }).references(() => programs.id),
    cohort: integer(),
    /** When they asked not to be called. Empty again once they ask to join or be called. */
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    /** The person in the sample chat, the same for everyone: nobody can chat as them. */
    isSample: boolean("is_sample").notNull().default(false),
    /** When they said no to a nudge. It never clears, and only stops more nudges. */
    nudgeDeclinedAt: timestamp("nudge_declined_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("contacts_enrolled_program_id_idx").on(table.enrolledProgramId),
    check(
      "contacts_program_and_cohort_together",
      sql`(${table.enrolledProgramId} is null) = (${table.cohort} is null)`
    ),
  ]
);

/** A person's one chat, like a WhatsApp thread: every visit and nudge goes here. */
export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    contactId: bigint("contact_id", { mode: "number" })
      .notNull()
      .unique()
      .references(() => contacts.id),
    /** The program they want to join. Only asking about one doesn't set it. */
    programId: bigint("program_id", { mode: "number" }).references(
      () => programs.id
    ),
    /** When they want to be called, kept here until there is a lead. */
    callTime: text("call_time"),
    /** The program they last asked about, for a detail they give after we ask. */
    lastProgramId: bigint("last_program_id", {
      mode: "number",
    }).references(() => programs.id),
    /** What the bot has asked, and may not ask again. */
    asked: jsonb().$type<Asked[]>().notNull().default([]),
    /** An issue too vague for a ticket. Their next message makes it one. */
    vagueIssue: jsonb("vague_issue").$type<VagueIssue>(),
    /** The busy mark: until when one reply, the owner, has this chat to itself. */
    busyUntil: timestamp("busy_until", { withTimezone: true }),
    busyOwner: uuid("busy_owner"),
    /** When the team last nudged them in this chat. Empty if never. */
    nudgedAt: timestamp("nudged_at", { withTimezone: true }),
    /**
     * When the team took this chat over. Empty after a handback. It stays for a
     * while after the time to answer ran out, so ask takeover.ts who has it.
     */
    takenOverAt: timestamp("taken_over_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    // The unique contact_id makes this redundant. Drop it once the version
    // that ran before one chat per person is gone (migrations only add).
    index("conversations_contact_id_idx").on(table.contactId),
    index("conversations_program_id_idx").on(table.programId),
    index("conversations_last_program_id_idx").on(table.lastProgramId),
    check(
      "conversations_busy_until_and_owner_together",
      sql`(${table.busyUntil} is null) = (${table.busyOwner} is null)`
    ),
  ]
);

/** One row for each time the bot tried to reply, the LLM read along, or the team wrote. */
export const decisions = pgTable(
  "decisions",
  {
    id: id(),
    conversationId: bigint("conversation_id", { mode: "number" })
      .notNull()
      .references(() => conversations.id),
    /** What the LLM understood, without its reply. Empty when it failed or declined. */
    understood: jsonb().$type<Understanding>(),
    /** What our code then saved, refused or created. */
    done: jsonb().$type<Done>(),
    /** A nudge the team wrote: the bot read and decided nothing. */
    isNudge: boolean("is_nudge").notNull().default(false),
    /** The LLM read along while the team had the chat. It sent nothing. */
    isRecording: boolean("is_recording").notNull().default(false),
    /**
     * "working" until the reply is saved, or what a read-along found: that ends
     * as "replied" too. It stays so if that never happens.
     */
    outcome: text().$type<"working" | "replied" | "failed">().notNull(),
    error: text(),
    createdAt: createdAt(),
  },
  (table) => [
    index("decisions_conversation_id_idx").on(table.conversationId),
    check(
      "decisions_outcome",
      sql`${table.outcome} in ('working', 'replied', 'failed')`
    ),
  ]
);

export const messages = pgTable(
  "messages",
  {
    /** Made in the browser, so sending the same message again changes nothing. */
    id: uuid().primaryKey(),
    /** The order in which messages arrived. */
    position: bigint({ mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    conversationId: bigint("conversation_id", { mode: "number" })
      .notNull()
      .references(() => conversations.id),
    /** "team" is a person on the team, in a takeover or with a nudge. */
    sender: text().$type<"contact" | "bot" | "team">().notNull(),
    text: text().notNull(),
    /** Answers to the bot's question that a screen can offer. Typing works too. */
    choices: jsonb().$type<string[]>(),
    /** The decision that answered this message, or that wrote it. A contact's message without one is unanswered. */
    decisionId: bigint("decision_id", { mode: "number" }).references(
      () => decisions.id
    ),
    /**
     * The decision whose LLM read this message of the contact's, and whose facts
     * are saved. The team can answer one that no LLM has read (unread.ts).
     */
    readBy: bigint("read_by", { mode: "number" }).references(
      () => decisions.id
    ),
    createdAt: createdAt(),
  },
  (table) => [
    index("messages_conversation_id_position_idx").on(
      table.conversationId,
      table.position
    ),
    index("messages_decision_id_idx").on(table.decisionId),
    index("messages_read_by_idx").on(table.readBy),
    check(
      "messages_sender",
      sql`${table.sender} in ('contact', 'bot', 'team')`
    ),
  ]
);

/**
 * A contact's interest in one program. Their details stay on the contact, so a
 * lead always shows the latest ones (ADR 0003). Only createLead adds a row.
 */
export const leads = pgTable(
  "leads",
  {
    id: id(),
    contactId: bigint("contact_id", { mode: "number" })
      .notNull()
      .references(() => contacts.id),
    programId: bigint("program_id", { mode: "number" })
      .notNull()
      .references(() => programs.id),
    /** The message that completed the lead. */
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id),
    /** When they would like to be called, in words. Not a booking. */
    callTime: text("call_time"),
    createdAt: createdAt(),
  },
  (table) => [
    unique("leads_contact_id_program_id_unique").on(
      table.contactId,
      table.programId
    ),
    index("leads_program_id_idx").on(table.programId),
    index("leads_message_id_idx").on(table.messageId),
  ]
);

/** One issue for the support team. The person is the conversation's contact. */
export const tickets = pgTable(
  "tickets",
  {
    /** Shown as a number such as T-1001. */
    id: bigint({ mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity({ startWith: 1001 }),
    conversationId: bigint("conversation_id", { mode: "number" })
      .notNull()
      .references(() => conversations.id),
    /** The message that made our code create it. */
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id),
    category: text().$type<Category>().notNull(),
    summary: text().notNull(),
    /** What the contact record said at the time, never what the person said. */
    wasEnrolled: boolean("was_enrolled").notNull(),
    /** The number or email they say they enrolled with. Nobody has checked it. */
    enrolledWith: text("enrolled_with"),
    /** When the team closed it. Empty while it is open. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /** When it was last opened again, by the team or by a new fact from the person. */
    reopenedAt: timestamp("reopened_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index("tickets_conversation_id_idx").on(table.conversationId),
    index("tickets_message_id_idx").on(table.messageId),
    check(
      "tickets_category",
      sql`${table.category} in ('Login', 'Payment', 'Recording', 'Other')`
    ),
  ]
);

/** The person's own words about a ticket, without copying them. */
export const ticketMessages = pgTable(
  "ticket_messages",
  {
    ticketId: bigint("ticket_id", { mode: "number" })
      .notNull()
      .references(() => tickets.id),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id),
  },
  (table) => [
    primaryKey({ columns: [table.ticketId, table.messageId] }),
    index("ticket_messages_message_id_idx").on(table.messageId),
  ]
);

export const llmCalls = pgTable(
  "llm_calls",
  {
    id: id(),
    decisionId: bigint("decision_id", { mode: "number" })
      .notNull()
      .references(() => decisions.id),
    purpose: text().notNull(),
    attempt: integer().notNull(),
    model: text().notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    /** Empty when OpenRouter never told us, for example after a timeout. */
    costUsd: numeric("cost_usd", { precision: 12, scale: 8, mode: "number" }),
    durationMs: integer("duration_ms").notNull(),
    outcome: text().$type<LlmOutcome>().notNull(),
    error: text(),
    /** The exact request body. The key is sent in a header, so it isn't here. */
    prompt: jsonb().notNull(),
    answer: text(),
    createdAt: createdAt(),
  },
  (table) => [index("llm_calls_decision_id_idx").on(table.decisionId)]
);
