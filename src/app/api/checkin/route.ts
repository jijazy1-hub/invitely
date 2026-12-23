// src/app/api/checkin/route.ts
// Check-in scanner API. Only the organiser, an admin, or someone holding the
// event's staff link may use it (see src/lib/checkin-auth.ts).
export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { authorizeCheckin, staffCookieName } from "@/lib/checkin-auth";
import { extractCode } from "@/utils/scan";
import { applyCheckin } from "@/lib/checkin-core";

export async function GET(req: Request) {
  try {
    const slug = new URL(req.url).searchParams.get("slug");
    if (!slug) return NextResponse.json({ error: "Slug required" }, { status: 400 });

    const access = await authorizeCheckin(req, slug);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

    // Counted in people: a party of 3 counts as 3.
    const [inside, expected] = await Promise.all([
      prisma.checkin.aggregate({ where: { eventId: access.eventId }, _sum: { admitted: true } }),
      prisma.guest.aggregate({ where: { eventId: access.eventId }, _sum: { partySize: true } }),
    ]);

    const res = NextResponse.json({ checkedIn: inside._sum.admitted ?? 0, total: expected._sum.partySize ?? 0 });
    // Remember this phone as door staff for 3 days, so scanning a card with the
    // phone's normal camera (which opens /v/<code>) also offers "Check in".
    if (access.viaKey) {
      res.cookies.set(staffCookieName(access.eventId), access.viaKey, {
        httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 3 * 24 * 60 * 60,
      });
    }
    return res;
  } catch (err) {
    console.error("/api/checkin GET error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const slug = typeof body.slug === "string" ? body.slug : "";
    const code = typeof body.code === "string" ? extractCode(body.code) : "";
    const count = Number.isFinite(body.count) ? Number(body.count) : null;
    if (!slug || !code) return NextResponse.json({ status: "invalid", message: "Missing slug or code." }, { status: 400 });

    const access = await authorizeCheckin(req, slug);
    if (!access.ok) {
      return NextResponse.json({ status: "unauthorized", message: access.error }, { status: access.status });
    }

    const outcome = await applyCheckin({ eventId: access.eventId, code, count, checkedInBy: access.checkedInBy });
    return NextResponse.json(outcome);
  } catch (err) {
    console.error("/api/checkin POST error:", err);
    return NextResponse.json({ status: "invalid", message: "Server error." }, { status: 500 });
  }
}
