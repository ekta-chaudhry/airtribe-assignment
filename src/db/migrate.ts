import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDb } from ".";

export async function migrateDatabase() {
  await migrate(getDb(), { migrationsFolder: "drizzle" });
}
