// The "max" data checks real number ranges. The default only checks the length.
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/** One standard format, such as +919876543210, or null if it isn't a real number. */
export function normalizePhone(written: string): string | null {
  const phone = parsePhoneNumberFromString(written, "IN");
  return phone?.isValid() ? phone.number : null;
}

/** The number the team should call: another one if they gave it. */
export const phoneToCall = (contact: {
  phone: string;
  preferredPhone: string | null;
}) => contact.preferredPhone ?? contact.phone;

/** A saved number the way people write it, such as +91 98765 43210. */
export function formatPhone(phone: string): string {
  return parsePhoneNumberFromString(phone)?.formatInternational() ?? phone;
}

/** Whether a text has this number in it, with or without the country code. */
export function mentionsPhone(text: string, phone: string): boolean {
  const number = parsePhoneNumberFromString(phone)?.nationalNumber ?? phone;
  return text.replace(/\D/g, "").includes(number);
}
