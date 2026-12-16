@AGENTS.md

# Program chat bot

A take-home assignment: a chat bot that turns visitors into sales leads and learners' problems into support tickets. Next.js, TypeScript, PostgreSQL, OpenRouter.

Requirements live in the spec issue on GitHub, and design decisions in `docs/adr/`. The original brief is private: write requirements in our own words, and ask the user when the spec leaves something open.

Bring every design choice to the user with a recommendation and a reason. They decide.

## Skills

Reach for skills unprompted. Before each piece of work, check the available skills for one that fits, start it with the Skill tool, and say which you are using or why you are skipping one.

| When                                                     | Skill                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| A requirement or design choice is fuzzy                  | `mattpocock-skills:grilling`                                 |
| A domain term or a hard-to-reverse decision gets settled | `mattpocock-skills:domain-modeling`                          |
| A fact about a library, API or host is needed            | `mattpocock-skills:research`                                 |
| Talking can't settle a design question                   | `mattpocock-skills:prototype`                                |
| Shaping a module or its interface                        | `mattpocock-skills:codebase-design`                          |
| Writing behaviour                                        | `mattpocock-skills:tdd`                                      |
| A bug survives the first fix                             | `mattpocock-skills:diagnosing-bugs`                          |
| Writing or changing tables, SQL or connections           | `supabase-postgres-best-practices`                           |
| Writing React or Next.js code                            | `vercel-react-best-practices`                                |
| Writing bot replies, errors or empty states              | `design:ux-copy`                                             |
| Building or changing a screen                            | `design:design-critique`, then `design:accessibility-review` |
| Checking a change in the real app                        | `run`                                                        |
| Code touches the API key or personal data                | `security-review`                                            |
| Reviewing an issue branch                                | `mattpocock-skills:code-review`                              |
| Writing a PR description                                 | `mattpocock-skills:pr`                                       |
| Editing this file or `docs/agents/`                      | `mattpocock-skills:writing-for-agents`                       |

- Use full names. `implement` says "tdd" and "code-review"; plain `code-review` is a different, built-in skill.
- The plugin lets only the user start `to-spec`, `to-tickets`, `implement`, `grill-with-docs`, `setup-matt-pocock-skills` and `retro`. When one is due, stop and give them the exact line to type, such as `/mattpocock-skills:implement 12`.
- The Postgres and React skills are third-party and git-ignored, so a fresh clone lacks them. Copy them into `.claude/skills/` from [supabase/agent-skills](https://github.com/supabase/agent-skills/tree/c9be0e931b7930f7d02126d04774d904c381e7d7/skills/supabase-postgres-best-practices) and [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/react-best-practices). Take their rules as advice: the installed Next.js docs and our ADRs win, and a new dependency is the user's decision.
- Subagents start blank. Name the skill each must use in its brief, and have it report that it used it.

## Building an issue

One issue per fresh session, on its own branch `issue-<number>-<slug>`. The user starts it with `/mattpocock-skills:implement <number>`.

1. **Plan.** Read the issue, the spec and the ADRs it touches. Post how you will build it and which behaviours you will test. Done when the user says yes; edit files only after that.
2. **Build** with `mattpocock-skills:tdd`. For a stubborn bug, use `mattpocock-skills:diagnosing-bugs`. Done when every agreed behaviour has a passing test.
3. **Evals and cost.**
   - Add the issue's own eval conversations.
   - If a prompt changed, get it through a fresh reader first (see Rules). Then run the eval conversations it affects and show every result, failures included.
   - If a prompt, the model or the number of LLM calls changed, show cost per conversation before and after.
4. **Review** with `mattpocock-skills:code-review`. Done when every finding is fixed or the user has accepted it.
5. **Walk through** the code with the user so they can review it. Done when they approve it.
6. **PR.** Write the description with `mattpocock-skills:pr`. Include which skills actually ran, what review caught and what the user changed.

When all issues are merged, follow `docs/agents/finish.md` for final testing, the README and submission checks.

## Rules

**Ask first, every time:**

- pushing or merging (committing on an issue branch is fine)
- creating accounts, spending money, deploying, or making anything public
- any batch of live LLM calls, evals included, with a rough call count
- the first live LLM call: get a total spending limit for the user's own key, then stay within it

**Cost is a design requirement.** The reviewer pays for calls on their own key, so every call is bounded and visible. Save the model, tokens and cost of every LLM call, retries included, with the decision log for its message.

**Migrations only add.** A push to `main` migrates the hosted database before the new version is live, so the old version runs on the new tables for a while. Remove or rename a column in a later PR, once nothing live uses it.

**Rewrite prompts, don't patch them.** A prompt is everything the LLM reads: the system text, the form's field descriptions and the lines our code adds for each situation.

- **One home per rule.** A field description says what the field means, the system text says how to behave, and our code decides when something applies. A change replaces the rule it affects.
- **Fresh reader.** The author of a change reads past its clashes. Before each eval run that follows a prompt change, give a new subagent only the prompts exactly as the LLM receives them, printed for about five different situations, and have it list every clash and gap. Done when each finding is fixed or the user has accepted it.
- **Full rewrite at the end of issue #6.** Rewrite both prompts as a whole, then run every eval once.

**API keys** stay out of chat, logs and git. The user puts their own OpenRouter key in the env file.

**Write everything fresh.** Code, prompts and data come from this project only, never from an employer's or another project's.
