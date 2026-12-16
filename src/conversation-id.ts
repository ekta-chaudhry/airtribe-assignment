/** The conversation id from a URL, or null if it can't be one. */
export function parseId(id: string): number | null {
  const number = Number(id);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}
