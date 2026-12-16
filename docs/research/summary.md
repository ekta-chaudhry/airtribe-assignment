# What we learned before designing

Read on 16 Dec 2026. Sources are in [openrouter.md](openrouter.md) and [hosting.md](hosting.md). Nothing here is decided. Decisions are recorded in `docs/adr/`.

## Findings that shape the design

1. **Money barely separates the designs.** With a small model, a full lead conversation costs about a tenth of a US cent with one call per message, and about a fifth with a tool loop. Speed, simplicity and reliability matter more.
2. **Structured output is not always guaranteed.** Some providers enforce the schema and others treat it as a strong hint. We can ask OpenRouter to use only providers that support it, and our code must still check every answer.
3. **Hidden thinking can double the cost.** It is billed as output and is on by default for several cheap models. The models we shortlisted let us turn it off.
4. **Giving up on a slow call usually still costs money.** OpenRouter bills a cancelled non-streaming call in full. Cancelling a streamed call stops the billing only with some providers. So the reply length needs a cap.
5. **Free models can't carry the demo.** Without at least $10 of credits bought, a key gets 50 free requests a day, and failed tries count.
6. **Errors can arrive looking like success.** An HTTP 200 can still contain an error, so we check the body too.
7. **Every response reports its tokens and cost,** with nothing to switch on.
8. **A key can be checked without paying,** using `GET /api/v1/key`.
9. **OpenRouter says never to keep a key where page JavaScript can read it,** which rules out `localStorage`.
10. **We can't hold a database lock while the LLM thinks.** Pooled connections drop session locks, and an open transaction would tie up a connection for seconds. Taking turns needs a "busy" marker saved on the conversation.

## Cost comparison

Prices are from OpenRouter's models API on 16 Dec 2026. The token counts are estimates, to be replaced by measured ones.

**Assumptions:** a lead takes 6 visitor messages. Each structured call sends about 1,300 tokens and returns 150. In the tool loop, 5 of the 6 messages use a tool, and each of those needs two calls of about 1,500 and 1,650 tokens in and 140 out in total. The separate reply call sends 700 and returns 80. Thinking is off, with no retries and no caching discount.

| Design                                               | Calls per message | Tokens per message (in / out) |
| ---------------------------------------------------- | ----------------- | ----------------------------- |
| One structured call                                  | 1                 | 1,300 / 150                   |
| Structured call, then a second call writes the reply | 2                 | 2,000 / 180                   |
| Tool loop                                            | 1.8 on average    | 2,875 / 130                   |

Cost for 1,000 full lead conversations, in US dollars. Divide by 1,000 for one conversation.

| Model                                    | One call | Two calls | Tool loop | One call, thinking on |
| ---------------------------------------- | -------- | --------- | --------- | --------------------- |
| `deepseek/deepseek-v4.1-flash`           | 0.82     | 1.12      | 1.24      | 2.26                  |
| `openai/gpt-6-luna`                      | 1.23     | 1.74      | 2.12      | 2.73                  |
| `anthropic/claude-haiku-5.5`             | 1.23     | 1.74      | 2.12      | 2.73                  |
| `google/gemini-3.1-flash-lite`           | 3.30     | 4.62      | 5.48      | 7.80                  |
| `anthropic/claude-sonnet-5.5` (stronger) | 24.60    | 34.80     | 42.30     | 54.60                 |

Thinking on assumes 500 extra output tokens per call.

**What cheaper might lose (our opinion, not from a source):**

- One call instead of two: the reply is written before our code acts, so our code must write the sentences that state results.
- A small model instead of a stronger one: more misread details in messy or Hinglish messages. Only our evals can show how many.
- Thinking off: weaker on messages with several things in them. Our evals should include some.
