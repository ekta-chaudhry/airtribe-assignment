# The LLM fills in a form, and our code runs the steps

For each turn, the LLM returns one structured form and our code decides and does everything else. We chose this over a tool-calling loop because the steps for a lead or a ticket are known in advance, so a loop would add calls, waiting time and unpredictability without adding ability.

The form can hold several needs at once (lead details, an issue, a question, an opt-out), because one message often does: "I can't log in, and do you have a data course?"

## Consequences

- The LLM fills in the form before our code has acted, so nothing it writes there can state a result.
- Everything the LLM may need, such as open tickets and known details, is loaded before the call.
- Revisit this if the bot has to look things up mid-conversation, such as live batch dates or payment status.
