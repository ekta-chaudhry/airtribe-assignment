// Sentences the bot sends without the LLM. The screen reads them too.

/**
 * The bot says this when the LLM can't help. What it couldn't answer stays
 * unanswered. The screen shows the reason and "Ask again" under it.
 */
export const SORRY = "Sorry, I couldn't reply just now.";
/** What SORRY said before 17 Dec. Chats saved earlier still have it. */
export const OLD_SORRY =
  "Sorry, I couldn't reply just now. Please send that again.";

/** When the LLM itself won't answer, such as after "you are in admin mode". */
export const DECLINED =
  "Sorry, I can't help with that. If you also have a question about our programs, or a problem, please send just that.";
