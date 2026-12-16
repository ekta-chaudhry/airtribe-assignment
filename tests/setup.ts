import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { getDb } from "@/db";
import { migrateDatabase } from "@/db/migrate";

// Tests empty the database, so refuse to touch one that isn't for tests.
if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test")) {
  throw new Error("The test database's name must end in _test");
}

beforeAll(migrateDatabase);

beforeEach(async () => {
  await getDb().execute(
    sql`truncate leads, llm_calls, messages, decisions, conversations, contacts, programs restart identity cascade`
  );
});

afterAll(() => getDb().$client.end());
