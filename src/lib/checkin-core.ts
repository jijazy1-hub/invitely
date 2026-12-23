// src/lib/checkin-core.ts
// The one place that decides whether a code may come in. Used by the live scanner
// (/api/checkin) and by the offline sync (/api/checkin/sync), so both follow the same rules:
//   - only CONFIRMED guests are admitted
//   - a guest's party (partySize) can come in all at once or in parts, never more than the party size
//   - concurrent scans can't over-admit (unique row + compare-and-set on the counter)
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { storedPhoto } from "@/lib/guest-photo";

export type GuestInfo = {
  name: string;
  seatNumber?: number;
  photo?: string | null;
  partySize: number;
  admitted: number;
};

export type CheckinOutcome = {
  status: "success" | "already_checked_in" | "invalid" | "declined" | "party";
  message: string;
  guest?: GuestInfo;
};

const time = (d: Date) => d.toLocaleTimeString("en-NG", { timeZone: "Africa/Lagos" });

export async function applyCheckin(opts: {
  eventId: string;
  code: string;
  checkedInBy: string;
  /** How many people are entering now. null = ask (parties) / 1 (single guests). */
  count?: number | null;
  /** If count is missing for a party, admit everyone still outside instead of asking. */
  fillParty?: boolean;
  /** When the scan really happened (offline scans), never in the future. */
  at?: Date;
}): Promise<CheckinOutcome> {
  const { eventId, code, checkedInBy } = opts;

  const rsvp = await prisma.rsvp.findUnique({
    where: { uniqueCode: code },
    include: { guest: { include: { checkin: true } } },
  });

  if (!rsvp || rsvp.guest.eventId !== eventId) {
    return { status: "invalid", message: "This code is not valid for this event." };
  }
  const party = Math.max(1, rsvp.guest.partySize ?? 1);
  const base = { name: rsvp.guest.name, seatNumber: rsvp.seatNumber ?? undefined, photo: storedPhoto(rsvp), partySize: party };
  const info = (admitted: number): GuestInfo => ({ ...base, admitted });

  if (rsvp.status === "DECLINED") {
    return { status: "declined", message: "This guest declined the invitation.", guest: info(0) };
  }
  if (rsvp.status !== "CONFIRMED") {
    return { status: "invalid", message: "Guest has not confirmed their RSVP.", guest: info(0) };
  }

  let existing = rsvp.guest.checkin;
  const doneMessage = (c: { admitted: number; checkedInAt: Date }) =>
    party > 1
      ? `All ${party} people from this party are already in (first at ${time(c.checkedInAt)}).`
      : `Already checked in at ${time(c.checkedInAt)}.`;

  // Up to two attempts: a concurrent scan may change the counter under us.
  for (let attempt = 0; attempt < 2; attempt++) {
    const admitted = existing?.admitted ?? 0;
    const remaining = party - admitted;

    if (existing && remaining <= 0) {
      return { status: "already_checked_in", message: doneMessage(existing), guest: info(admitted) };
    }

    // Parties: ask how many are coming in now, unless told.
    let n = 1;
    if (party > 1) {
      if (opts.count == null && !opts.fillParty) {
        return {
          status: "party",
          message: admitted > 0 ? `${admitted} of ${party} already in. ${remaining} still outside.` : `This card admits ${party} people.`,
          guest: info(admitted),
        };
      }
      n = Math.min(Math.max(1, Math.floor(opts.count ?? remaining)), remaining);
    }

    try {
      if (!existing) {
        const at = opts.at && opts.at.getTime() <= Date.now() ? opts.at : new Date();
        await prisma.checkin.create({ data: { eventId, guestId: rsvp.guestId, checkedInBy, admitted: n, checkedInAt: at } });
      } else {
        const res = await prisma.checkin.updateMany({
          where: { guestId: rsvp.guestId, admitted: existing.admitted },
          data: { admitted: existing.admitted + n },
        });
        if (res.count === 0) throw Object.assign(new Error("race"), { race: true });
      }
    } catch (e) {
      const race = (e as any)?.race || (e as any)?.code === "P2002";
      if (!race) throw e;
      existing = await prisma.checkin.findUnique({ where: { guestId: rsvp.guestId } });
      continue; // re-evaluate against the fresh counter
    }

    const total = admitted + n;
    return {
      status: "success",
      message: party > 1 ? `${n} admitted (${total} of ${party} from this party are in).` : "Guest successfully checked in.",
      guest: info(total),
    };
  }

  return { status: "already_checked_in", message: "Another scanner just checked this guest in.", guest: info(existing?.admitted ?? 0) };
}
