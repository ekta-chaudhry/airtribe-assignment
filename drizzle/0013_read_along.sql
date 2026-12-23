ALTER TABLE "decisions" ADD COLUMN "is_recording" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "read_by" bigint;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_read_by_decisions_id_fk" FOREIGN KEY ("read_by") REFERENCES "public"."decisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_read_by_idx" ON "messages" USING btree ("read_by");--> statement-breakpoint
-- The bot reads whatever it answers. What the team answered before this
-- migration was read by no LLM, so it stays unread.
UPDATE "messages" SET "read_by" = "decision_id"
WHERE "sender" = 'contact'
  AND "decision_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "messages" AS "answer" WHERE "answer"."decision_id" = "messages"."decision_id" AND "answer"."sender" = 'team');--> statement-breakpoint
-- The team wrote these, and only sent them through the bot's side.
UPDATE "messages" SET "sender" = 'team'
FROM "decisions"
WHERE "decisions"."id" = "messages"."decision_id"
  AND "decisions"."is_nudge"
  AND "messages"."sender" = 'bot';
