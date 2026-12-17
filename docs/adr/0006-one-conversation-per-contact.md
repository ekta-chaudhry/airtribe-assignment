# One conversation per contact, like WhatsApp

Each contact has exactly one conversation, enforced by a unique `contact_id`. Opening a chat with a known number continues it, and a nudge is a message in it. The bot then keeps the earlier messages, what it has asked and the program in view, and the team sees one chat per person.

## Considered options

- **A new conversation for each visit:** what we had first. Every visit started without the earlier messages, and the code had to look across chats for the latest program, for an unanswered nudge and for tickets it could only mention.
- **Continue the latest conversation, but allow several:** keeps two ways to be in the same state, and every query still has to pick the latest.

## Consequences

- What the bot may ask only once, and its introduction, are once per contact, not per visit. Tickets stay open to updates for the whole chat.
- "Try a case" can't start a clean chat for a ready-made person, so each case run is someone new with a copy of that person's profile.
- A nudge is marked on its decision, because it is no longer the first message of its chat.
