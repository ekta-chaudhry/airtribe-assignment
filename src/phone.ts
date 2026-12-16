// The "max" data checks real number ranges. The default only checks the length.
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/** One standard format, such as +919876543210, or null if it isn't a real number. */
export function normalizePhone(written: string): string | null {
  const phone = parsePhoneNumberFromString(written, "IN");
  return phone?.isValid() ? phone.number : null;
}
