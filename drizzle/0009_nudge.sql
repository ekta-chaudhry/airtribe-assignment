ALTER TABLE "contacts" ADD COLUMN "nudge_declined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "nudged_at" timestamp with time zone;--> statement-breakpoint
-- Chats from before 0007 never saved the program they last asked about, such
-- as the sample visitors' chats. Take it from their latest reply that named one.
UPDATE "conversations" AS "c" SET "last_program_id" = "p"."id"
FROM "programs" AS "p"
WHERE "c"."last_program_id" IS NULL
  AND "p"."name" = (
    SELECT "d"."understood" -> 'programs' ->> 0
    FROM "decisions" AS "d"
    WHERE "d"."conversation_id" = "c"."id"
      AND jsonb_typeof("d"."understood" -> 'programs') = 'array'
      AND jsonb_array_length("d"."understood" -> 'programs') = 1
    ORDER BY "d"."id" DESC
    LIMIT 1
  );
