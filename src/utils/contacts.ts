// src/utils/contacts.ts
// Phone handling for event contacts (MC, vendors...). More relaxed than guest phones:
// vendors may use landlines or foreign numbers. Safe to import in the browser.
import { normalizePhone, isValidPhone } from "@/utils/phone";

export const CONTACT_ROLES = [
  "MC", "Planner / Coordinator", "Caterer", "Photographer", "Videographer", "DJ / Band",
  "Decorator", "Makeup artist", "Cake vendor", "Venue manager", "Security", "Head usher",
  "Transport", "Aso-ebi vendor", "Officiant", "Family contact",
] as const;

/** Returns { phone } (cleaned) or { error }. */
export function cleanContactPhone(raw: string): { phone: string } | { error: string } {
  const value = (raw ?? "").trim();
  if (!value) return { error: "Enter a phone number." };
  if (/[^\d\s+\-().]/.test(value)) return { error: "Use digits only, e.g. 08012345678 or +447700900123." };
  const international = value.startsWith("+") && !value.startsWith("+234");
  const digits = value.replace(/\D/g, "");
  if (international) {
    if (digits.length < 8 || digits.length > 15) return { error: "That international number looks the wrong length." };
    return { phone: `+${digits}` };
  }
  const n = normalizePhone(value);
  if (isValidPhone(n)) return { phone: n };
  if (digits.length >= 7 && digits.length <= 15) return { phone: n }; // landline or other
  return { error: "That phone number looks too short or too long." };
}

/** Digits for a wa.me link (international, no +), or null if we can't tell. */
export function whatsappDigits(phone: string): string | null {
  if (phone.startsWith("+")) return phone.slice(1);
  if (/^0[789][01]\d{8}$/.test(phone)) return `234${phone.slice(1)}`;
  return null;
}
