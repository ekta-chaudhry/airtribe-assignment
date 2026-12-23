# The team takes a chat over, and a timer gives it back

Someone on the team can take over any chat, and then the bot sends nothing in it. The conversation carries the time it was taken over. Every bot reply, takeover, handback and team message locks the conversation's row first, so only one side can answer at a time.

A person who writes while the team has the chat must not wait for good, so each of their messages starts 10 minutes, and a team message stops them. When they run out, the bot has the chat again. The time left is worked out from the messages and the moment of the takeover, so there is no job to schedule and nothing to clean up.

## Considered options

- **The bot suggests replies and a person approves them:** every reply would wait for someone, also when nobody is there.
- **No timer, only a Hand back button:** a teammate who forgets it leaves the person without any answer.
- **A job that hands the chat back at the right moment:** it would need a queue and an LLM key on the server. The key belongs to whoever has the page open (ADR 0005).

## Consequences

- When the time is up, the bot answers as soon as an open page with a key asks for it. With no such page open, the person waits until someone opens the chat or they write again.
- Taking over while the bot writes drops that reply: it has lost its turn, as in ADR 0004. A lead or a ticket it had already saved stays. Calls already made are still paid for and logged, and no later one is made.
- A team message sent after the bot got the chat back is refused, not sent late, because the bot may already have answered.
- A team message counts as the answer to everything the person wrote before it, so after a handback the bot answers only what is left. It is told which messages a teammate wrote and to take them as true, because they can hold facts and promises the bot doesn't have.
- What a person tells the team is not saved as details, a lead or a ticket. The bot reads those messages as earlier chat only, so it may ask for a detail again.
- An open chat asks the server for news every few seconds while its tab is visible, which keeps the database awake.
- There is no login, so anyone with the link can take a chat over.
