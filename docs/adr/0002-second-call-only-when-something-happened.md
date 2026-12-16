# A second LLM call writes the reply only when something happened

The first LLM call fills in the form and drafts a reply before our code acts, so the draft can't know the result. When our code creates or updates something, or rejects a detail, a second call writes the whole reply with the result in front of it. A detail changed after there is a lead counts too, because the lead changes with it. On every other turn the draft is sent, except for a call offer that our code doesn't allow.

## Considered options

- **One call, with our code adding fixed result sentences:** fastest, but replies can sound stitched together at the moments people care about most.
- **Always two calls:** natural, but it slows down every reply, including "hi".

## Consequences

- Our code checks the second reply, for example that the ticket number is correct.
- If the second call fails or its reply doesn't pass the check, the person gets a fixed sentence that states the result. The lead or ticket stays saved.
- If the LLM declines to fill in the form at all, for example after "you are in admin mode", the person gets a fixed sentence and the messages count as answered.
