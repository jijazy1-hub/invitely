// src/app/api/events/[eventId]/guests/copy/route.ts
// POST { fromEventId }: copy another of your events' guests into this one.
// Use it for a wedding with several events (traditional, white wedding, reception).
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";
import { getUserPlan } from "@/lib/plans";

export const dynamic = "force-dynamic";
type Ctx = { params: { eventId: string } };

// GET: the user's other events (to choose from)
export async function GET(_req: Request, { params }: Ctx) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const events = await prisma.event.findMany({
    where: { userId, id: { not: params.eventId } },
    orderBy: { date: "desc" },
    select: { id: true, name: true, date: true, _count: { select: { guests: true } } },
    take: 100,
  });
  return NextResponse.json({ events });
}

export async function POST(req: Request, { params }: Ctx) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const fromEventId = String(body.fromEventId || "");
  if (!fromEventId || fromEventId === params.eventId) {
    return NextResponse.json({ error: "Choose a different event to copy from." }, { status: 400 });
  }

  const [target, source] = await Promise.all([
    prisma.event.findFirst({ where: { id: params.eventId, userId } }),
    prisma.event.findFirst({ where: { id: fromEventId, userId } }),
  ]);
  if (!target || !source) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  try {
    const plan = await getUserPlan(userId);
    let guests = await prisma.guest.findMany({
      where: { eventId: fromEventId },
      select: { name: true, phone: true, email: true, partySize: true },
    });

    const have = await prisma.guest.findMany({ where: { eventId: params.eventId }, select: { phone: true } });
    const existing = new Set(have.map((g) => g.phone));
    const fresh = guests.filter((g) => !existing.has(g.phone));
    let toAdd = fresh;
    let skippedForLimit = 0;
    if (plan.maxGuests !== null) {
      const room = Math.max(0, plan.maxGuests - have.length);
      skippedForLimit = Math.max(0, fresh.length - room);
      toAdd = fresh.slice(0, room);
    }

    const res = await prisma.guest.createMany({
      data: toAdd.map((g) => ({ eventId: params.eventId, name: g.name, phone: g.phone, email: g.email, partySize: g.partySize, importedVia: "COPIED" })),
      skipDuplicates: true,
    });

    return NextResponse.json({
      copied: res.count,
      alreadyThere: guests.length - fresh.length,
      skippedForLimit,
    });
  } catch (err) {
    console.error("[GUESTS][COPY]", err);
    return NextResponse.json({ error: "Could not copy guests." }, { status: 500 });
  }
}
