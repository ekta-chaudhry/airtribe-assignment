import { execFile } from "node:child_process";
import { userInfo } from "node:os";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { programs } from "@/db/schema";

/** Runs the deploy step the way Vercel's build does. */
function deployStep(env: Record<string, string>) {
  return new Promise<{ exitCode: number; output: string }>((done) =>
    execFile(
      "node_modules/.bin/tsx",
      ["src/db/deploy.ts"],
      // Only these settings, so nothing else from this laptop leaks in. Postgres
      // uses USER when the address has no username, as the test one may not.
      {
        env: {
          PATH: process.env.PATH!,
          USER: userInfo().username,
          NODE_ENV: "test",
          ...env,
        },
      },
      (error, stdout, stderr) =>
        done({
          exitCode: error ? Number(error.code) : 0,
          output: stdout + stderr,
        })
    )
  );
}

describe("the deploy step", () => {
  it("updates the database on a production deploy", async () => {
    const { exitCode } = await deployStep({
      VERCEL_ENV: "production",
      DATABASE_URL: process.env.DATABASE_URL!,
    });
    expect(exitCode).toBe(0);
    expect(await getDb().select().from(programs)).toHaveLength(3);
  });

  it("uses Neon's direct address, not the pooled one", async () => {
    const { exitCode, output } = await deployStep({
      VERCEL_ENV: "production",
      // Only works once "-pooler" is gone from the host.
      DATABASE_URL: process.env.DATABASE_URL!.replace(
        "localhost",
        "localhost-pooler"
      ),
    });
    expect(output).not.toContain("failed");
    expect(exitCode).toBe(0);
  });

  it("leaves the database alone on a preview", async () => {
    const { exitCode } = await deployStep({
      VERCEL_ENV: "preview",
      DATABASE_URL: process.env.DATABASE_URL!,
    });
    expect(exitCode).toBe(0);
    expect(await getDb().select().from(programs)).toHaveLength(0);
  });

  it.each([
    [
      "the database can't be reached",
      "postgresql://bob:pa55word@secret.invalid/db",
    ],
    [
      "the address is broken",
      "postgresql://bob:pa55word@secret.invalid:port/db",
    ],
    ["the address is missing", ""],
  ])(
    "stops the build when %s, without printing the address",
    async (_, url) => {
      const { exitCode, output } = await deployStep({
        VERCEL_ENV: "production",
        DATABASE_URL: url,
      });
      expect(exitCode).toBe(1);
      expect(output).toContain("failed");
      expect(output).not.toMatch(/secret\.invalid|pa55word|bob/);
    }
  );
});
