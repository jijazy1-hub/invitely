// src/app/api/events/[eventId]/contacts/route.ts
// Organiser-only CRUD for an event's key contacts (MC, vendors...).
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";
import { cleanContactPhone } from "@/utils/contacts";

export const dynamic = "force-dynamic";

type Ctx = { params: { eventId: string } };
const MAX_CONTACTS = 500;

async function owned(eventId: string) {
  const { userId } = await auth();
  if (!userId) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const event = await prisma.event.findFirst({ where: { id: eventId, userId }, select: { id: true } });
  if (!event) return { error: NextResponse.json({ error: "Event not found" }, { status: 404 }) };
  return { event };
}

function readFields(body: any): { name: string; role: string; phone: string; notes: string | null } | { error: string } {
  const name = String(body?.name ?? "").trim().replace(/\s+/g, " ");
  const role = String(body?.role ?? "").trim().replace(/\s+/g, " ");
  const notes = String(body?.notes ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Enter a name (2–80 characters)." };
  if (role.length < 2 || role.length > 60) return { error: "Enter a role, e.g. MC or Caterer." };
  if (notes.length > 200) return { error: "Notes can be up to 200 characters." };
  const p = cleanContactPhone(String(body?.phone ?? ""));
  if ("error" in p) return { error: p.error };
  return { name, role, phone: p.phone, notes: notes || null };
}

export async function GET(_req: Request, { params }: Ctx) {
  const o = await owned(params.eventId);
  if ("error" in o) return o.error;
  const contacts = await prisma.eventContact.findMany({
    where: { eventId: params.eventId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return NextResponse.json({ contacts });
}

export async function POST(req: Request, { params }: Ctx) {
  const o = await owned(params.eventId);
  if ("error" in o) return o.error;
  const body = await req.json().catch(() => null);
  const f = readFields(body);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });

  const count = await prisma.eventContact.count({ where: { eventId: params.eventId } });
  if (count >= MAX_CONTACTS) return NextResponse.json({ error: `You can add up to ${MAX_CONTACTS} contacts.` }, { status: 400 });

  const contact = await prisma.eventContact.create({ data: { eventId: params.eventId, ...f, sortOrder: count } });
  return NextResponse.json({ contact }, { status: 201 });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const o = await owned(params.eventId);
  if ("error" in o) return o.error;
  const body = await req.json().catch(() => null);
  const id = String(body?.id ?? "");
  const f = readFields(body);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const res = await prisma.eventContact.updateMany({ where: { id, eventId: params.eventId }, data: f });
  if (res.count === 0) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  const contact = await prisma.eventContact.findUnique({ where: { id } });
  return NextResponse.json({ contact });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const o = await owned(params.eventId);
  if ("error" in o) return o.error;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const res = await prisma.eventContact.deleteMany({ where: { id, eventId: params.eventId } });
  if (res.count === 0) return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
