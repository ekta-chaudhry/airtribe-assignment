# Hosting research (checked 16 Dec 2026)

Sources are vendor docs and pricing pages only. "Not documented" means the vendor page I read does not say.

## Short answers

1. **App host.** Vercel Hobby fits best. Max request time is 300 s on Hobby, set with `export const maxDuration`. It does not sleep, and it is free. Region `bom1` (Mumbai) is available. Railway Free sleeps; Render Free sleeps about 1 minute to wake and its free Postgres expires after 30 days.
2. **Postgres.** Neon Free (scales to zero in 5 min, wakes in "a few hundred ms", no pause) or Supabase Free (Mumbai, but pauses after 1 week idle). Render's free database is unusable here. Railway's database is not clearly free.
3. **Pooling.** Both Neon and Supabase pool in transaction mode. `SELECT ... FOR UPDATE` and `pg_advisory_xact_lock` live inside one transaction, so they should work. Session-level advisory locks, `SET`, `LISTEN` do not.
4. **Best two.** Vercel + Neon; Vercel + Supabase (steps in section 4).

## 1. App hosts

|                | Vercel Hobby                                                              | Railway Free                                                           | Render Free                                                             |
| -------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Max request    | 300 s                                                                     | 15 min (data flowing)                                                  | 100 min ([source](https://render.com/docs/render-vs-vercel-comparison)) |
| Sleeps         | No idle sleep documented                                                  | Yes, after 5-10 min                                                    | Yes, after 15 min                                                       |
| Wake           | Not applicable                                                            | "small cold-boot delay", first request may 502                         | about 1 min                                                             |
| Price          | $0 (1M invocations a month, [Hobby](https://vercel.com/docs/plans/hobby)) | $0, $5 credit a month                                                  | $0                                                                      |
| Card           | Not documented                                                            | Not required                                                           | Not documented                                                          |
| India region   | Mumbai `bom1`                                                             | Singapore only ([regions](https://docs.railway.com/reference/regions)) | Singapore only ([regions](https://render.com/docs/regions))             |
| After response | `after()` / `waitUntil`                                                   | Normal server process                                                  | Normal server process                                                   |

**What the source says**

- Vercel Hobby: max duration 300 s, default 300 s; set `export const maxDuration = N` in the route file. [Vercel duration](https://vercel.com/docs/functions/configuring-functions/duration)
- Vercel terms: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." [Terms](https://vercel.com/legal/terms)
- Vercel Hobby runs functions in one region. `bom1` is Mumbai. Set `regions` in `vercel.json`. New projects default to `iad1` (Washington). [Regions config](https://vercel.com/docs/functions/configuring-functions/region), [region list](https://vercel.com/docs/regions)
- Vercel deploys a private personal repo if you own it and the GitHub App has access. [Vercel for GitHub](https://vercel.com/docs/git/vercel-for-github)
- `after()` is best-effort, shares the route's `maxDuration`, is not retried. On Vercel it uses `waitUntil`. [Next.js after](https://nextjs.org/docs/app/api-reference/functions/after), [duration](https://vercel.com/docs/functions/configuring-functions/duration)
- Railway: Free plan $0 with $5 usage, no card, 0.5 GB RAM, 1 vCPU. Trial is 30 days. [Pricing](https://railway.com/pricing), [plans](https://docs.railway.com/pricing/plans)
- Railway sleep: Serverless setting; inactive after 5 min without outbound traffic. Whether it is on by default: not stated. [App sleeping](https://docs.railway.com/reference/app-sleeping)
- Railway requests last up to 15 min, closed after 5 min of no data. [Limits](https://docs.railway.com/networking/public-networking/specs-and-limits)
- Railway: deploy from GitHub, then Generate Domain; private repos not covered; has a pre-deploy command. [Guide](https://railway.com/guides/nextjs), [pre-deploy](https://docs.railway.com/deployments/pre-deploy-command)
- Render free web service: spins down after 15 min, wakes in about 1 min, 750 hours a month, "not for production". [Render free](https://render.com/docs/free)
- Render deploys public or private repos from a connected account. Pre-deploy command is for paid services only. [Web services](https://render.com/docs/web-services), [deploys](https://render.com/docs/deploys)

**Our reading**

- Vercel has no server to wake; first load is a cold start only. Fluid compute (default) adds bytecode caching and pre-warming. [Fluid](https://vercel.com/docs/fluid-compute)
- Vercel's "non-commercial" wording plausibly covers a job-application demo, but it is our judgment, not a vendor statement.

## 2. Postgres

|                   | Neon Free                        | Supabase Free          | Render Free                                  | Railway             |
| ----------------- | -------------------------------- | ---------------------- | -------------------------------------------- | ------------------- |
| Storage           | 1 GB per project                 | 500 MB                 | 1 GB                                         | Not documented here |
| Compute           | 100 CU-hours a month, up to 2 CU | Shared CPU, 500 MB RAM | 256 MB RAM, 100 connections                  | Not documented here |
| Idle              | Suspends after 5 min             | Paused after 1 week    | Expires after 30 days, deleted 14 days later | Not documented here |
| Wake              | "a few hundred ms"               | Not documented         | Not applicable                               | Not documented here |
| Region near India | Singapore (no Mumbai)            | Mumbai                 | Singapore                                    | Singapore           |
| Card              | Not required                     | Not documented         | Not documented                               | Not documented      |

**What the source says**

- Neon: [plans](https://neon.com/docs/introduction/plans), [pricing](https://neon.com/pricing), [scale to zero](https://neon.com/docs/introduction/scale-to-zero), [regions](https://neon.com/docs/introduction/regions). Free cannot disable scale to zero. Going over compute or egress suspends the project until next period; storage over the limit blocks writes; data is not deleted.
- Supabase Free: 2 projects, 500 MB, paused after 1 week idle. Nano compute: 60 direct connections, 200 pooler clients, pool size 15. Restore window after pause is 1 year. [Billing](https://supabase.com/docs/guides/platform/billing-on-supabase), [compute](https://supabase.com/docs/guides/platform/compute-and-disk), [upgrading](https://supabase.com/docs/guides/platform/upgrading), [regions](https://supabase.com/docs/guides/platform/regions)
- Supabase strings: direct `db.<ref>.supabase.co:5432` (IPv6 only unless add-on); shared pooler session mode 5432 and transaction mode 6543, both IPv4. [Connecting](https://supabase.com/docs/guides/database/connecting-to-postgres)
- Render free Postgres: 1 GB, one per workspace, expires 30 days after creation, no backups or pooling. [Render free](https://render.com/docs/free)
- Railway Postgres: single node, private `DATABASE_URL`, public URL via TCP Proxy (billed as egress). Connection limits, storage, sleep: not on that page. Pricing page says databases start on Hobby but also lists them on Free (contradiction). [Postgres](https://docs.railway.com/databases/postgresql), [pricing](https://railway.com/pricing)

**Our reading**

- Render's database would die 30 days after creation, breaking a demo that must be live after submission.
- Supabase's weekly pause is the main risk for "opened days later".

## 3. Connections from a serverless host

**What the source says**

- Neon: use pooled for serverless; direct for migrations, `LISTEN`, session-level advisory locks, `SET`. Not supported pooled: `SET/RESET`, `LISTEN`, SQL `PREPARE`, session-level advisory locks. Protocol-level prepared statements work. [Neon pooling](https://neon.com/docs/connect/connection-pooling)
- Neon recommends `pg` with `@vercel/functions` on Vercel Fluid (not its serverless driver), no double pooling. [Neon](https://neon.com/docs/connect/choose-connection)
- Supabase: transaction mode (6543) for serverless. Shared pooler does not support prepared statements (`prepare: false` in Postgres.js). Session state (`set`, `listen/notify`, session advisory locks) does not persist. It names no single driver for Vercel. [Connecting](https://supabase.com/docs/guides/database/connecting-to-postgres), [drivers](https://supabase.com/docs/guides/database/connecting-to-postgres/serverless-drivers)
- PgBouncer: `SET`, `LISTEN`, `PREPARE`, session-level advisory locks "Never" work in transaction mode. [PgBouncer features](https://www.pgbouncer.org/features.html)
- Vercel: module-level `pg` Pool plus `attachDatabasePool` from `@vercel/functions`, short idle timeout (about 5 s). [Vercel guide](https://vercel.com/kb/guide/connection-pooling-with-functions)
- Postgres: row locks from `FOR UPDATE` are held until transaction end; transaction-level advisory locks are released at transaction end. [Postgres locking](https://www.postgresql.org/docs/current/explicit-locking.html)

**Our reading**

- Inside one transaction, `SELECT ... FOR UPDATE` and `pg_advisory_xact_lock` stay on one server connection, so they should work through a transaction pooler. No vendor page says so in words; verify with a live test.
- Do not hold a lock across the LLM call: the transaction would stay open for up to 30 s. Take the lock in the short save transaction, or keep state in a row.
- No vendor documents shared in-memory state across instances, so burst coalescing needs a database check.

## 4. Best two combinations: steps

Both use Vercel Hobby. Set function region to match the database: `sin1` with Neon Singapore, `bom1` with Supabase Mumbai.

1. Create the database (Neon: Singapore; Supabase: Mumbai). Copy the pooled and direct strings.
2. Vercel dashboard: import the private GitHub repo (you must own it; grant the GitHub App access). [Vercel for GitHub](https://vercel.com/docs/git/vercel-for-github)
3. Add env vars (pooled `DATABASE_URL`, LLM key) for Production; deploy. Redeploy after any change.
4. Add `export const maxDuration = 60` (or more) to the route; set `regions` in `vercel.json`.
5. Open the `.vercel.app` URL.

**Migrations.** Vercel's pages I read give no migration step: not documented. Railway offers a pre-deploy command; Render's is paid only. Neon says use the direct connection for migrations. **Our reading:** run migrations from your laptop against the direct string before each deploy.

## Not documented / needs a live test

- Whether a Vercel Hobby account needs a card.
- Vercel cold-start time for this app; Supabase restore-from-pause time.
- Whether `FOR UPDATE` and `pg_advisory_xact_lock` behave through each pooler (test both).
- Latency Vercel `sin1` or `bom1` to Neon Singapore.
- Railway free-plan database, its limits and sleep; whether Railway sleep is on by default.
- Render and Railway terms on non-commercial use.
- Supabase free connection limit beyond Nano table; Supabase card requirement.
