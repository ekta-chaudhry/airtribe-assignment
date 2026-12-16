/**
 * Hindi verbs show a gender, and we never know theirs. Only someone who writes
 * Hindi gets this rule: its examples end up in English replies otherwise.
 */
export const NO_GENDER =
  'Use no word that shows if they or you are a man or a woman. Write "kya aapko call chahiye?" and "apna email bata dijiye", not "kya aap call chahte hain?" or "kya aap bata sakte hain?". Call yourself "hum".';

/** Words that no English sentence has. */
const HINDI =
  /[ऀ-ॿ]|\b(hai|hain|hoon|mujhe|mera|meri|kya|nahi|nahin|karna|chahiye|aap|bhai|kaise|mein)\b/i;

export const isHindi = (text: string) => HINDI.test(text);
