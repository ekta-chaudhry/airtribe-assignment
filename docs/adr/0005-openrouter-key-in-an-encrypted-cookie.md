# A visitor's OpenRouter key stays in an encrypted cookie

People test the hosted demo with their own OpenRouter key. We keep it in an encrypted cookie that page scripts can't read (HttpOnly). The server decrypts it for each request, makes the calls and never saves or logs it. The key is checked with OpenRouter when it is entered, so a wrong one fails straight away.

## Considered options

- **`localStorage`:** any script on the page can read it, and OpenRouter's docs say not to do this.
- **Encrypted in our database:** we would be storing other people's keys, and a leak would expose them all.

## Consequences

- The hosted demo has no key of its own to fall back on. Without a key, people can look at saved conversations, leads and tickets, but the bot doesn't reply.
- A reply can only run inside a request from the person's browser, so nothing that calls the LLM can run in the background.
- Someone who changes browser has to enter the key again.
