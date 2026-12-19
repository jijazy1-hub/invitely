// src/app/team/[eventId]/page.tsx
// Shareable "day-of team" page: event details + key contacts. No account needed;
// access is by the unguessable ?key= link. A service worker keeps it available offline.
import type { Metadata } from "next";
import { Phone, MessageCircle, MapPin, CalendarDays, Shirt } from "lucide-react";
import prisma from "@/lib/prisma";
import { isValidTeamKey } from "@/lib/team-auth";
import { formatDate } from "@/lib/utils";
import { whatsappDigits } from "@/utils/contacts";
import { TeamOffline } from "@/components/events/team-offline";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Day-of team", robots: { index: false, follow: false } };

export default async function TeamViewPage({
  params, searchParams,
}: { params: { eventId: string }; searchParams: { key?: string } }) {
  const valid = isValidTeamKey(params.eventId, searchParams.key);
  const event = valid
    ? await prisma.event.findUnique({
        where: { id: params.eventId },
        include: { contacts: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
      })
    : null;

  if (!event) {
    return (
      <main className="min-h-screen bg-[#FAFAF8] flex items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-bold text-stone-900">Link not valid</h1>
          <p className="mt-2 text-sm text-stone-500">This team link is incorrect or has changed. Ask the host to send it again.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAFAF8] px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <header className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">Day-of team</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-[#0A2810]">{event.name}</h1>
        </header>

        <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3 text-sm text-stone-700">
          <p className="flex items-start gap-3"><CalendarDays className="h-4 w-4 mt-0.5 shrink-0 text-stone-400" />
            <span>{formatDate(event.date)}{event.time ? ` · ${event.time}` : ""}</span></p>
          <p className="flex items-start gap-3"><MapPin className="h-4 w-4 mt-0.5 shrink-0 text-stone-400" />
            <span>{event.venue}</span></p>
          {event.dressCode && (
            <p className="flex items-start gap-3"><Shirt className="h-4 w-4 mt-0.5 shrink-0 text-stone-400" />
              <span>{event.dressCode}</span></p>
          )}
          {event.organizerName && event.organizerPhone && (
            <p className="pt-2 border-t border-stone-100 text-stone-500">
              Host contact: <a className="font-medium text-stone-800" href={`tel:${event.organizerPhone}`}>{event.organizerName} · {event.organizerPhone}</a>
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white">
          <h2 className="px-5 pt-5 pb-2 font-semibold text-stone-900">Key contacts</h2>
          {event.contacts.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-stone-500">No contacts added yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {event.contacts.map((c) => {
                const wa = whatsappDigits(c.phone);
                return (
                  <li key={c.id} className="flex items-center gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-stone-900">{c.name}</p>
                      <p className="text-xs text-stone-500">{c.role}{c.notes ? ` · ${c.notes}` : ""}</p>
                      <p className="mt-0.5 text-xs text-stone-400">{c.phone}</p>
                    </div>
                    <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#0A2810] text-white"><Phone className="h-4 w-4" /></a>
                    {wa && (
                      <a href={`https://wa.me/${wa}`} aria-label={`WhatsApp ${c.name}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-white"><MessageCircle className="h-4 w-4" /></a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <TeamOffline />
      </div>
    </main>
  );
}
