import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { LlmOutcome } from "@/llm";
import type { Understanding } from "@/bot/understand";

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

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    contactId: bigint("contact_id", { mode: "number" })
      .notNull()
      .references(() => contacts.id),
    /** The busy mark: until when one reply, the owner, has this chat to itself. */
    busyUntil: timestamp("busy_until", { withTimezone: true }),
    busyOwner: uuid("busy_owner"),
    createdAt: createdAt(),
  },
  (table) => [
    index("conversations_contact_id_idx").on(table.contactId),
    check(
      "conversations_busy_until_and_owner_together",
      sql`(${table.busyUntil} is null) = (${table.busyOwner} is null)`
    ),
  ]
);

/** One row for each time the bot tried to reply. */
export const decisions = pgTable(
  "decisions",
  {
    id: id(),
    conversationId: bigint("conversation_id", { mode: "number" })
      .notNull()
      .references(() => conversations.id),
    /** What the LLM understood, without its reply. Empty when it failed. */
    understood: jsonb().$type<Understanding>(),
    /** "working" until the reply is saved. It stays so if that never happens. */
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
    sender: text().$type<"contact" | "bot">().notNull(),
    text: text().notNull(),
    /** The decision that answered this message, or that wrote it. A contact's message without one is unanswered. */
    decisionId: bigint("decision_id", { mode: "number" }).references(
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
    check("messages_sender", sql`${table.sender} in ('contact', 'bot')`),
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
