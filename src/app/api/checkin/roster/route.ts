// src/app/api/checkin/roster/route.ts
// The guest list for the scanner, so it can keep working with no signal.
// Same access rules as the scanner. Phone numbers are masked (last 4 digits only).
export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { authorizeCheckin } from "@/lib/checkin-auth";
import { storedPhoto } from "@/lib/guest-photo";

export async function GET(req: Request) {
  try {
    const slug = new URL(req.url).searchParams.get("slug");
    if (!slug) return NextResponse.json({ error: "Slug required" }, { status: 400 });
    const access = await authorizeCheckin(req, slug);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

    const guests = await prisma.guest.findMany({
      where: { eventId: access.eventId },
      select: {
        id: true, name: true, phone: true, partySize: true,
        rsvp: { select: { status: true, uniqueCode: true, seatNumber: true, photoUrl: true, guestPhoto: true } },
        checkin: { select: { admitted: true, checkedInAt: true } },
      },
      orderBy: { name: "asc" },
    });

    const rows = guests.map((g) => {
      const status = g.rsvp?.status ?? "PENDING";
      const photo = g.rsvp ? storedPhoto(g.rsvp) : null;
      return {
        id: g.id,
        n: g.name,
        p: g.phone.replace(/\D/g, "").slice(-4),
        s: status as "PENDING" | "CONFIRMED" | "DECLINED",
        c: status === "CONFIRMED" ? g.rsvp?.uniqueCode ?? null : null,
        q: g.rsvp?.seatNumber ?? null,
        // Only photo links travel in the roster (embedded photos would make it huge).
        ph: photo && photo.startsWith("http") ? photo : null,
        z: Math.max(1, g.partySize ?? 1),
        a: g.checkin?.admitted ?? 0,
      };
    });

    return NextResponse.json({ guests: rows, syncedAt: Date.now() });
  } catch (err) {
    console.error("/api/checkin/roster error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
