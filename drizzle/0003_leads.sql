CREATE TABLE "leads" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "leads_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"contact_id" bigint NOT NULL,
	"program_id" bigint NOT NULL,
	"message_id" uuid NOT NULL,
	"call_time" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leads_contact_id_program_id_unique" UNIQUE("contact_id","program_id")
);
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "preferred_phone" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "program_id" bigint;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "call_time" text;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "done" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "choices" jsonb;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leads_program_id_idx" ON "leads" USING btree ("program_id");--> statement-breakpoint
CREATE INDEX "leads_message_id_idx" ON "leads" USING btree ("message_id");--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversations_program_id_idx" ON "conversations" USING btree ("program_id");