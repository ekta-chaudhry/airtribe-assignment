DROP INDEX "conversations_contact_id_idx";--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "is_nudge" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_contact_id_unique" UNIQUE("contact_id");--> statement-breakpoint
-- Nudges sent before this migration were the first message of their own chat.
UPDATE "decisions" SET "is_nudge" = true WHERE "id" IN (
  SELECT DISTINCT ON ("messages"."conversation_id") "messages"."decision_id"
  FROM "messages"
  JOIN "conversations" ON "conversations"."id" = "messages"."conversation_id"
  WHERE "conversations"."nudged_at" IS NOT NULL
  ORDER BY "messages"."conversation_id", "messages"."position"
);
