import { getDb } from ".";
import { migrateDatabase } from "./migrate";
import { seed } from "./seed";

/**
 * Runs in Vercel's build, before the app is built: updates the hosted
 * database, or stops the build so that the current version stays live.
 */
async function main() {
  // Previews are built from unmerged code, so they may not change the database.
  if (process.env.VERCEL_ENV !== "production") {
    console.log("Not a production deploy, so the database is left alone.");
    return;
  }
  process.env.DATABASE_URL = directAddress(process.env.DATABASE_URL ?? "");
  await migrateDatabase();
  await seed();
  await getDb().$client.end();
  console.log("The hosted database is up to date.");
}

/** The app uses Neon's pooled address, but Neon asks for the direct one here. */
function directAddress(address: string) {
  const url = new URL(address);
  url.hostname = url.hostname.replace(/^([^.]+)-pooler(?=\.|$)/, "$1");
  return url.href;
}

main().catch((error) => {
  // An error's message can hold the database's address, so only print its code.
  const code = error?.cause?.code ?? error?.code ?? "unknown";
  console.error(`Updating the hosted database failed (code: ${code}).`);
  process.exit(1);
});
