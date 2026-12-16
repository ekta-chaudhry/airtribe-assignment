import { getDb } from ".";
import { migrateDatabase } from "./migrate";
import { seed } from "./seed";

async function main() {
  await migrateDatabase();
  await seed();
  await getDb().$client.end();
  console.log("The database is ready.");
}

void main();
