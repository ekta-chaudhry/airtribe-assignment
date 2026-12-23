# Program chat bot

A chat bot for a company that runs live, cohort-based programs. It turns visitors into complete sales leads and turns enrolled learners' problems into support tickets. The LLM reads the messages and writes the replies, while our code keeps every rule and keeps a log of what happened and what each call cost.

**Demo: <https://cohort-chat.vercel.app>**

Without a key you can look around: the demo opens on a finished sample chat, which can be read but not added to, and the Leads and Tickets pages work. To chat with the bot yourself, choose **Add key** in the top bar and paste your own [OpenRouter](https://openrouter.ai) key. Every call is made on your key. The demo is open to everyone, so don't enter real details.

Built with Next.js, TypeScript, PostgreSQL (Drizzle) and OpenRouter. The demo is hosted on Vercel and Neon in Singapore.

## What to try

- **The sample chat.** A finished, read-only example: Meera asks about Data Analytics, gives her details, becomes a lead and picks a call time. Choose any bot message to see how that reply was made. **Start your own chat** takes you to a new one.
- **Become a lead.** Choose **New chat**, then **Your own**, and ask about a program. The bot answers first and then asks for your details one or two at a time. Once all six are there (name, email, phone, program, years of experience and current role), it reads them back and offers two call times. Correct a detail later and the lead changes with it.
- **Report a problem as an enrolled learner.** In **New chat**, **Chat as someone** opens the chat of Rohan or Priya, who are enrolled. These chats are shared by everyone who tries the demo. Say something vague ("something's broken") and the bot asks one question. Say something clear ("the recording of Tuesday's class is missing") and it creates a ticket and gives you its number. Later details go onto the same ticket. A different problem gets its own ticket.
- **Try the ready-made cases.** **Try a case** has chats such as a failed payment from someone who isn't enrolled, two needs in one message, two missing recordings, Hinglish, a person who won't share their email, and an attempt to break the rules.
- **Leads.** Ready-to-call leads are grouped by the call time picked. Unfinished visitors show what is missing. Visitors who only asked about a program can be **nudged**: the team sends them a first message about it. Someone who says no or "stop" is never nudged again. **Send and take over** also takes the chat over, so the team answers them instead of the bot.
- **Tickets.** Tickets are grouped by category. **Close** a ticket, then write to the bot as that person with a new fact about it: the ticket opens again and shows "Reopened".
- **Take over a chat.** Choose **Take over** in any chat but the sample and the bot goes quiet. **Write as** switches between the team and the person, so you can play both sides, without a key. The person's messages start a 10-minute countdown, and an answer from the team stops it. **Hand back**, or let the time run out, and the bot answers what is still waiting.
- **Tell the team something.** Take a chat over, add your key, and write as the person: "I'm Asha, asha@example.com, I want to join Data Analytics". After 5 quiet seconds the LLM reads it and the panel shows what was saved. The person gets no message.
- **The panel beside the chat.** **What the team gets** shows the lead or ticket. **How this reply was made** shows what the person wrote, what the bot understood and what it did, then each LLM call with its model, tokens, cost, time, and its exact prompt and answer. The whole chat's cost is at the bottom.

## How it works

**The LLM understands and our code decides.** Each reply goes through these steps:

1. A message is saved as soon as it arrives. The bot waits 1.5 seconds so that a quick burst of messages gets one reply.
2. A busy mark on the conversation stops a second tab from replying at the same time. It expires after 40 seconds ([ADR 0004](docs/adr/0004-one-reply-at-a-time-with-an-expiring-busy-mark.md)).
3. **The first call (`understand`)** fills in one structured form: the person's needs, any details given, the problem and which ticket it belongs to, and a draft reply ([ADR 0001](docs/adr/0001-structured-output-over-tool-loop.md)).
4. **Our rules** decide what to do. This step only calculates, with no database and no LLM: whether a lead is complete, whether a ticket is new or an update, and what may be asked only once.
5. Everything is saved in one short transaction: the details, the lead or ticket, and the decision log.
6. **The second call (`write_reply`)** runs only when something was created, updated or refused, so that the reply can state the real result. On every other turn the draft is sent ([ADR 0002](docs/adr/0002-second-call-only-when-something-happened.md)).

**Limits, from the code:**

| Limit                             | Value                                                                    |
| --------------------------------- | ------------------------------------------------------------------------ |
| LLM calls per reply               | 3 at most: `understand`, `write_reply` and one retry shared between them |
| LLM calls per reading along       | 2 at most: `record` and one retry                                        |
| Reading along before a reply      | usually 1 reading; none starts after 10 seconds                          |
| Time per call                     | 10 seconds                                                               |
| Time per reply                    | 25 seconds, all calls included                                           |
| Output tokens per call            | 600                                                                      |
| Characters per message            | 2,000                                                                    |
| Messages of history the bot reads | the last 20                                                              |

If a call fails twice, nothing is half-saved. The person gets a fixed sentence asking them to send the message again, or saying what was saved. A wrong key, or one that is out of credit, is not retried, and the page asks the person to check it.

**One chat per person**, like WhatsApp. A known phone number continues its chat, and a nudge is a message in it ([ADR 0006](docs/adr/0006-one-conversation-per-contact.md)).

**The team can take a chat over.** While it has the chat, the server refuses every bot reply, whichever tab asks. A bot reply still being written is dropped. After a handback, or when a message has waited 10 minutes, the bot answers only what the team left unanswered, and it knows which messages a teammate wrote ([ADR 0007](docs/adr/0007-the-team-takes-a-chat-over-and-a-timer-gives-it-back.md)).

**The LLM reads along while the team has the chat.** Five seconds after the person's last message, the open page asks the server to read what is new, with the key of whoever has the page open. One call with a short prompt of its own fills in the same facts as in a reply, and the same rules save details, leads, tickets and "stop messaging me". Nothing is sent. What the team answered and nobody read is read after the handback, before the bot replies. When something is read late, what the person said since then wins. **It can misread, and nobody confirms before it is saved**, so the panel shows what it read and what it saved ([ADR 0008](docs/adr/0008-the-llm-reads-along-while-the-team-has-the-chat.md)).

**The decision log** keeps one row per reply or reading (what was understood, what was done, any error) and one row per LLM call: its purpose, attempt, model, tokens, cost, time, and its exact prompt and answer. Retries and failed calls are logged too. The panel beside the chat shows this log.

## Design choices

Each choice has its reasons and the options we turned down in [`docs/adr/`](docs/adr/).

- **A form, not a tool loop** ([0001](docs/adr/0001-structured-output-over-tool-loop.md)). The steps for a lead or a ticket are known in advance, so a loop would add calls, waiting and unpredictability without adding ability.
- **A second call only when something happened** ([0002](docs/adr/0002-second-call-only-when-something-happened.md)). The reply states what really happened, and "hi" still costs one call.
- **Details live on the contact, and a lead is a small row** ([0003](docs/adr/0003-profile-on-the-contact-lead-as-a-small-row.md)). A returning person or a nudged one is never asked again, and a correction is one change in one place.
- **One reply at a time, with an expiring busy mark** ([0004](docs/adr/0004-one-reply-at-a-time-with-an-expiring-busy-mark.md)). A burst of messages gets one reply, and a crashed server can't block a chat for good.
- **The reviewer's key stays in an encrypted, HttpOnly cookie** ([0005](docs/adr/0005-openrouter-key-in-an-encrypted-cookie.md)). It is checked with OpenRouter when entered, and never saved or logged.
- **One conversation per contact** ([0006](docs/adr/0006-one-conversation-per-contact.md)).
- **The team takes a chat over, and a timer gives it back** ([0007](docs/adr/0007-the-team-takes-a-chat-over-and-a-timer-gives-it-back.md)). Nobody is left without an answer because a teammate forgot to hand back.
- **The LLM reads along while the team has the chat** ([0008](docs/adr/0008-the-llm-reads-along-while-the-team-has-the-chat.md)). The team types nothing twice, and no key of ours is needed.

The screens and the reasons behind them are in [`docs/design.md`](docs/design.md). The words we use (lead, ticket, nudge, decision log and more) are defined in [`GLOSSARY.md`](GLOSSARY.md). What we checked about OpenRouter and hosting before designing is in [`docs/research/`](docs/research/).

## Cost

The model is `openai/gpt-6-luna` with thinking off. It can be changed with `LLM_MODEL`.

From the last full eval run:

- **About $0.0005 per conversation** on average ($0.00048).
- **About $0.0012 for a full lead conversation** ($0.00116). The spec's target was under $0.003.
- An `understand` call reads about 4,200 input tokens. Letting the team close tickets added about 115 more, about $0.00001 per message.
- While the team has a chat, each reading along costs one `record` call: about 1,900 input tokens, at most about $0.0003. After a handback, the notes about what a teammate wrote add about 100 input tokens.

Three things keep it there. Most replies need one call, a second call runs only when something happened, and the history is capped at 20 messages. The hard limits above also cap any single reply at 3 calls of at most 600 output tokens each.

## Evals

The evals are 69 scripted conversations, run with the real LLM through the same entry function as the app. Each turn has checks on what the bot understood, what it replied and what it saved. Some of the cases: two needs in one message, two different missing recordings, an email corrected after the lead exists, a quick burst of messages, Hinglish, a refused detail, a failed payment from someone who isn't enrolled, an attempt to make the bot break its rules, nudges, closed tickets, chats the team hands back, and reading along while the team has the chat.

```bash
npm run evals -- --limit 0.10                    # every conversation, stop at $0.10
npm run evals -- --limit 0.02 "hinglish" "burst"  # only the ones whose names match
```

- The key is read from `OPENROUTER_API_KEY` in `.env.local` only.
- The evals use a database of their own, `airtribe_evals` on localhost, or `EVAL_DATABASE_URL`. Create it first.
- The spending limit is in US dollars and covers every run in that database, so a run stops before it can overspend.

**Latest results:**

- The last full run, of 56 conversations, passed **252 of 258 checks**.
- The 3 closed-ticket conversations were added later and run once. One check still fails there.
- The 3 handback and 7 reading-along conversations were added last, and run with the 6 nudge ones. 60 of 63 checks passed, at $0.00045 per conversation. After a fix, the 3 conversations that failed and 2 nudge ones close to them were run again, and all 20 of their checks passed. The other 11 were not re-run after that fix.

Checks that still fail:

- **Messy lead: refuses a detail.** The bot repeats "you can send your email any time".
- **Messy ticket: chases it, and asks for a person.** The reply is right (no new ticket, the number given, one sorry, "can't connect you to a person here") but doesn't use the words "chat bot".
- **Data Analytics** mentions the earlier batch twice.
- **Lead: a fresher** misses 0 years of experience for a student.
- **Quick burst** misses the program question in `needs`.
- **Closed ticket: solved, then a different problem.** The ticket stays closed and the reply is right, but the bot still lists a problem in `needs`, so the team's panel says "Has a problem".

The last three of the 56 were not re-run after the final prompt changes.

## Run it locally

You need **Node 24** and **PostgreSQL 16** running on localhost.

```bash
git clone https://github.com/ekta-chaudhry/airtribe-assignment.git
cd airtribe-assignment
npm ci
cp .env.example .env.local
```

Fill in `.env.local`:

- `DATABASE_URL`, such as `postgresql://localhost:5432/airtribe`
- `KEY_COOKIE_SECRET`, made with `openssl rand -base64 32`
- `OPENROUTER_API_KEY` only if you will run the evals. The app never uses it: you add your key on the page, as on the demo.

Then create the database, set it up and start the app:

```bash
createdb airtribe
npm run db:setup   # runs the migrations and adds the programs, the ready-made people and the sample chat
npm run dev
```

Open <http://localhost:3000>.

**Tests** use a real PostgreSQL database and a fake LLM, so they cost nothing. The database's name must end in `_test`, because the tests empty it.

```bash
createdb airtribe_test
npm test           # or set TEST_DATABASE_URL to use another *_test database
npm run typecheck
npm run lint
```

## Known limits

**Cut to keep the build small:**

- There is no email typo check. "asha@gmial.com" is saved as written. The bot reads the details back, so the person can spot it.
- Someone who reports a failed payment and gives a mistyped email isn't asked which email or number they enrolled with.
- A message with both a failed payment and a finished lead makes the bot ask two things at once.
- Two vague problems in one message make one ticket, not two.
- An email sent together with the number someone enrolled with may be asked for again.

**Known gaps:**

- Two rules live only in the prompt, so the model can break them: explaining a refused detail only once, and saying which batch a fact is from only once. The eval that checks the first one still fails.
- The fixed sentences used when the LLM fails are in English only.
- There is no login and no rate limit. The Leads and Tickets pages, nudges, closing tickets and taking a chat over are open to anyone with the link.
- A nudge is sent exactly as the team writes it, with no check. Its program comes from the record, not the text.
- Each person has one chat, so what the bot asks only once is asked once ever. A learner who comes back later with a new, vague problem gets a ticket with no question about it, and the bot offers a call at most twice.
- When the bot can't tell a new problem from an old one, the message goes onto the old ticket. If that ticket was closed, this reopens it.
- After a person says a closed ticket's problem is fixed, the team's panel can still say "Has a problem". The ticket stays closed.
- Asking for a person gets "can't connect you to a person here", also when the team could take over, and nobody on the team is told. The person isn't told when a teammate joins, apart from "The team" above their messages.
- What someone tells the team is read only while a page with a key has that chat open. Until then it waits, and the panel says so.
- Reading along can misread, and the panel has no form to correct what was saved. The person can correct a detail by saying so.
- If the reading before a reply fails, the bot replies anyway and may ask for something they already told the team.
- When the 10 minutes run out, the bot answers only once a page with a key has that chat open.
- A chat left open in a visible tab keeps asking the server for news, so the free database never sleeps and uses up its monthly hours.
- The program dates in the seed data and the recorded sample chat were true when written, and they go stale.
- The evals have been run on `openai/gpt-6-luna` only. The other models the spec meant to compare haven't been tried.

## Next steps

- Forms for the team to correct what was saved.
- Read along without an open page, which needs a queue and a key on the server.
- Tell the team when someone asks for a person.
- Tell the person when their ticket is closed. Closing sends them nothing today, by choice.
- A login for the team's pages and a rate limit on the bot.
- The cuts above, starting with the email typo check.

## Credits

- The buttons, inputs and tooltips start from [shadcn/ui](https://ui.shadcn.com) components, restyled for this app.
- The font is [Instrument Sans](https://fonts.google.com/specimen/Instrument+Sans).
