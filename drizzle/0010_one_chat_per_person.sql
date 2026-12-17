DROP INDEX "conversations_contact_id_idx";--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "is_nudge" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_contact_id_unique" UNIQUE("contact_id");--> statement-breakpoint
-- Nudges sent before this migration: the only replies the team wrote, so the
-- bot understood nothing and made no LLM call. Declined replies have a call.
UPDATE "decisions" SET "is_nudge" = true
WHERE "outcome" = 'replied'
  AND "understood" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "llm_calls" WHERE "llm_calls"."decision_id" = "decisions"."id")
  AND EXISTS (SELECT 1 FROM "messages" WHERE "messages"."decision_id" = "decisions"."id" AND "messages"."sender" = 'bot');
