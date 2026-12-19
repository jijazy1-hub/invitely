// src/lib/team-auth.ts
// The shareable "team page" (/team/<eventId>?key=...) shows an event's key contacts
// and details to the people working the day. Like the door-staff link, the key is an
// HMAC of the event id: unguessable, usable for this event only, and needs no account.
import crypto from "crypto";

function secret(): string | null {
  return process.env.CHECKIN_SECRET?.trim() || process.env.CLERK_SECRET_KEY?.trim() || null;
}

export function teamKeyFor(eventId: string): string | null {
  const s = secret();
  if (!s) return null;
  return crypto.createHmac("sha256", s).update(`invitely-team:${eventId}`).digest("base64url").slice(0, 32);
}

export function isValidTeamKey(eventId: string, given: string | null | undefined): boolean {
  if (!given) return false;
  const expected = teamKeyFor(eventId);
  if (!expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
