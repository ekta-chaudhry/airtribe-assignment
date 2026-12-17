# A second LLM call writes the reply only when something happened

The first LLM call fills in the form and drafts a reply before our code acts, so the draft can't know the result. When our code creates or updates something, or rejects a detail, a second call writes the whole reply with the result in front of it. A detail changed after there is a lead counts too, because the lead changes with it, and so does asking in this message not to be called, because only our code knows whether the team has their email. A draft with nothing in it besides the introduction also goes to the second call, which answers what it can. On every other turn the draft is sent.

Two parts of the draft have a field of their own, so that our code can add them to either reply: the introduction, only in the first one, and the question that asks for details for a call. Our code decides when to ask that question, and saves it as asked only if it added it. When it adds the question, the question takes the place of what the draft says next, so the reply asks one thing.

## Considered options

- **One call, with our code adding fixed result sentences:** fastest, but replies can sound stitched together at the moments people care about most.
- **Always two calls:** natural, but it slows down every reply, including "hi".

## Consequences

- Our code checks the second reply, for example that the ticket number is correct.
- If the second call fails or its reply doesn't pass the check, the person gets the draft's answers, then a fixed sentence that states the result. The lead or ticket stays saved. If there is no result to state, because the draft was only blank, the person gets the sorry message and the messages stay unanswered.
- If the LLM declines to fill in the form at all, for example after "you are in admin mode", the person gets a fixed sentence and the messages count as answered.
