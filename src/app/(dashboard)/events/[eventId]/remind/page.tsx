// src/app/(dashboard)/events/[eventId]/remind/page.tsx
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import prisma from "@/lib/prisma";
import { appUrl } from "@/lib/site";
import { whatsappDigits } from "@/utils/contacts";
import { RemindList } from "@/components/events/remind-list";

export const dynamic = "force-dynamic";

export default async function RemindPage({ params }: { params: { eventId: string } }) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  const event = await prisma.event.findFirst({ where: { id: params.eventId, userId } });
  if (!event) redirect("/events");

  const guests = await prisma.guest.findMany({
    where: { eventId: event.id },
    orderBy: { name: "asc" },
    select: { id: true, name: true, phone: true, rsvp: { select: { status: true } } },
  });

  const date = event.date.toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <Link href={`/events/${event.id}/guests`} className="inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-800">
          <ArrowLeft className="h-4 w-4" /> Back to guest list
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-stone-900">Remind guests on WhatsApp</h1>
        <p className="text-sm text-stone-500">
          Each tap opens your own WhatsApp with the message ready. Press send, come back, and tap the next guest.
        </p>
      </div>
      <RemindList
        eventId={event.id}
        eventName={event.name}
        dateText={date}
        venue={event.venue}
        link={`${appUrl()}/invite/${event.slug}`}
        guests={guests.map((g) => ({
          id: g.id,
          name: g.name,
          wa: whatsappDigits(g.phone),
          status: (g.rsvp?.status ?? "PENDING") as "PENDING" | "CONFIRMED" | "DECLINED",
        }))}
      />
    </div>
  );
}
