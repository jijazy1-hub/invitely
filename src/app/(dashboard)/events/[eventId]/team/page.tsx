// src/app/(dashboard)/events/[eventId]/team/page.tsx
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import prisma from "@/lib/prisma";
import { appUrl } from "@/lib/site";
import { teamKeyFor } from "@/lib/team-auth";
import { TeamManager } from "@/components/events/team-manager";

export const dynamic = "force-dynamic";

export default async function TeamPage({ params }: { params: { eventId: string } }) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const event = await prisma.event.findFirst({ where: { id: params.eventId, userId } });
  if (!event) redirect("/events");

  const contacts = await prisma.eventContact.findMany({
    where: { eventId: event.id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const key = teamKeyFor(event.id);
  const teamUrl = key ? `${appUrl()}/team/${event.id}?key=${key}` : null;

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <Link href={`/events/${event.id}`} className="inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-800">
          <ArrowLeft className="h-4 w-4" /> Back to {event.name}
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-stone-900">Day-of team &amp; contacts</h1>
        <p className="text-sm text-stone-500">
          Add your MC, vendors and key family contacts, then share one link with everyone working the day.
          The page works offline once it has been opened on a phone.
        </p>
      </div>
      <TeamManager
        eventId={event.id}
        eventName={event.name}
        teamUrl={teamUrl}
        initial={contacts.map((c) => ({ id: c.id, name: c.name, role: c.role, phone: c.phone, notes: c.notes }))}
      />
    </div>
  );
}
