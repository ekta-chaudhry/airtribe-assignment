ALTER TABLE "messages" DROP CONSTRAINT "messages_sender";--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "taken_over_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender" CHECK ("messages"."sender" in ('contact', 'bot', 'team'));