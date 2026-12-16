# One reply at a time, using a busy mark that expires

Every message is saved the moment it arrives. The bot waits briefly, then answers everything unanswered in one reply. While it works, the conversation carries a "busy" mark in the database, so a second request, such as the same chat open in another tab, can't start its own reply. Messages that arrive meanwhile go into the next single reply.

The mark expires after a short time, so a server that crashes mid-reply can't block the conversation for good. If it had already saved a ticket, the messages on that ticket get their reply first, and newer ones get the next reply. Otherwise a new problem could be mistaken for the one already saved.

## Considered options

- **Reply to every message:** more calls, and the bot may ask for a detail just as the person sends it.
- **Cancel and restart on each new message:** one good reply, but cancelled calls can still be billed.
- **Hold a database lock while the LLM works:** pooled connections drop session locks, and an open transaction would tie up a connection for seconds.

## Consequences

- Every reply is slower by the length of the wait.
- The expiry must be longer than the slowest allowed reply. A reply that outlives its mark must not save a reply, a lead, a ticket or anything else it decided. Only its LLM calls stay in the decision log, because they were paid for. Each call is saved as soon as it ends.
