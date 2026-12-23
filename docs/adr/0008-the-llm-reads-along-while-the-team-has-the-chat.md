# The LLM reads along while the team has the chat

While the team has a chat, the person still gives details, reports problems and says "stop messaging me". The LLM reads those messages and our code saves what they hold, by the same rules as in a reply. It sends the person nothing. Nobody on the team fills in a form.

An open page with a key asks for each reading, once the person has been quiet for 5 seconds. A reading is one LLM call and at most one retry. It has a prompt of its own, shorter than the bot's, with the same fields for the facts. It gets a row in the decision log like a reply, and it uses the busy mark of ADR 0004, so a reading and a reply never run at once.

"Read by the LLM" and "answered" are two facts about a message. A message the team answered is still read, and no message is read twice. After a handback, whatever the team answered and nobody read is read first, so the bot's reply knows it.

## Considered options

- **The team records things by hand:** no misreadings, but it means forms to build, and a teammate has to type what the person just said.
- **A job on the server with a queue and a key of ours:** it would also read with no page open, but we would pay, and ADR 0005 keeps the key with whoever has the page open.
- **Read only after the handback:** fewer calls, but the team would see a lead or a ticket only once it is done with the chat.
- **Use the bot's own prompt and drop its reply:** one prompt to keep, but twice the input to pay for, and rules about writing that don't apply.

## Consequences

- With no page with a key open, messages wait unread, and the panel says so. The prompt then tells the LLM which day they were written.
- The LLM can misread, and nobody confirms before it is saved. The panel shows what was read and what was saved, but there is no form to correct it. The person can correct a detail by saying so.
- A problem that is too vague makes no ticket. The bot would ask about it once; here the team does the asking, and a clear answer makes the ticket.
- A reading that fails saves nothing and sends no sorry message. The messages stay unread, and the page doesn't try again by itself until the person writes more.
- If the reading before a reply fails, the bot replies anyway and may ask for something they already told the team. If the key is the problem, it stops.
- That makes it possible to read an old message after a newer one. Then a detail, a yes or a "stop" from the old one is saved only if the person said nothing about it since.
- Each reading costs an LLM call, also when there is nothing to save.
- A nudge is saved as the team's message, and sending one can take the chat over. The answer to it is read even if a teammate replied first.
