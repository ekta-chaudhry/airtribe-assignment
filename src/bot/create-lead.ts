import { and, eq } from "drizzle-orm";
import { contacts, leads } from "@/db/schema";
import { normalizePhone } from "@/phone";
import { isEmail } from "./decide";
import type { Transaction } from "./turn";

type Contact = typeof contacts.$inferSelect;

export type Missing =
  "name" | "email" | "phone" | "program" | "yearsOfExperience" | "currentRole";

/** Which of the six details a lead needs aren't there, or aren't valid. */
function missingDetails(person: Contact, programId: number | null): Missing[] {
  const there: Record<Missing, boolean> = {
    program: programId !== null,
    name: Boolean(person.name?.trim()),
    email: person.email !== null && isEmail(person.email),
    phone: normalizePhone(person.preferredPhone ?? person.phone) !== null,
    yearsOfExperience: person.yearsOfExperience !== null,
    currentRole: Boolean(person.currentRole?.trim()),
  };
  return (Object.keys(there) as Missing[]).filter((detail) => !there[detail]);
}

/**
 * The only function that creates a lead (ADR 0003). It reads the contact again
 * and locks it, because another chat may have changed it a moment ago.
 */
export async function createLead(
  tx: Transaction,
  lead: {
    contactId: number;
    programId: number | null;
    messageId: string;
    callTime: string | null;
  }
) {
  const [person] = await tx
    .select()
    .from(contacts)
    .where(eq(contacts.id, lead.contactId))
    .for("no key update");
  const { programId } = lead;
  const missing = missingDetails(person, programId);
  if (programId === null || missing.length > 0) {
    return { status: "incomplete" as const, missing };
  }

  const [created] = await tx
    .insert(leads)
    .values({ ...lead, programId })
    .onConflictDoNothing()
    .returning({ id: leads.id });
  if (created) return { status: "created" as const, person };

  const [existing] = await tx
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.contactId, person.id), eq(leads.programId, programId)));
  return { status: "already_there" as const, leadId: existing.id };
}
