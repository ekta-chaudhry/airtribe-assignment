# Personal details live on the contact, and a lead is a small row

Name, email, years of experience and current role are saved once, on the contact, as soon as the person gives each one. What the chat is about (the program they want, the issue they have) is saved on the conversation. A lead only links a contact to a program, and is created when no detail is missing.

This lets any later chat, or a nudge, reuse what the person already told us, and a correction is one change in one place.

## Considered options

- **Details on the conversation:** a returning person would be asked for everything again.
- **A copy of the details on each lead:** the database could refuse an incomplete lead, but a corrected email would have to be updated in several places, and they could drift apart.

## Consequences

- The database can't reject an incomplete lead by itself. One function creates leads, and it checks every detail first.
- A lead always shows the person's latest details, not the ones they had when it was created.
