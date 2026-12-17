import type { CreatedLead } from "./save";

/**
 * One detail on each line, so the person can spot a mistake. The reply must
 * hold these lines exactly, so a screen can show them as a card.
 */
export function readBack(lead: CreatedLead): string[] {
  const years = lead.yearsOfExperience === 1 ? "year" : "years";
  return [
    `Name: ${lead.name}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone}`,
    `Experience: ${lead.yearsOfExperience} ${years}`,
    `Role: ${lead.currentRole}`,
  ];
}
