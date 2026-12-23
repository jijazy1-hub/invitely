// src/components/guests/copy-guests.tsx
// Modal: copy the guest list of another of your events into this one.
"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";

type Opt = { id: string; name: string; date: string; _count: { guests: number } };

export function CopyGuests({ eventId, onClose, onDone }: { eventId: string; onClose: () => void; onDone: () => void }) {
  const [events, setEvents] = useState<Opt[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/events/${eventId}/guests/copy`)
      .then((r) => r.json())
      .then((d) => setEvents(d.events ?? []))
      .catch(() => setErr("Could not load your events."));
  }, [eventId]);

  const copy = async (fromEventId: string) => {
    setBusy(fromEventId); setErr(null);
    try {
      const res = await fetch(`/api/events/${eventId}/guests/copy`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fromEventId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(d.error || "Could not copy guests."); return; }
      const bits = [`${d.copied} guest${d.copied === 1 ? "" : "s"} copied`];
      if (d.alreadyThere) bits.push(`${d.alreadyThere} already on this list`);
      if (d.skippedForLimit) bits.push(`${d.skippedForLimit} skipped (plan limit)`);
      setMsg(bits.join(", ") + ".");
    } catch { setErr("No connection. Please try again."); }
    finally { setBusy(null); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">Copy guests from another event</h2>
            <p className="mt-1 text-sm text-stone-500">Hosting a traditional wedding and a white wedding? Bring the same guests across. Guests already here are skipped.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-stone-400 hover:text-stone-700"><X className="h-5 w-5" /></button>
        </div>
        <div className="mt-4 space-y-2 max-h-72 overflow-y-auto">
          {events === null && !err && <Loader2 className="mx-auto h-5 w-5 animate-spin text-stone-400" />}
          {events?.length === 0 && <p className="text-sm text-stone-500">You have no other events yet.</p>}
          {events?.map((e) => (
            <div key={e.id} className="flex items-center gap-3 rounded-lg border border-stone-200 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-stone-900">{e.name}</p>
                <p className="text-xs text-stone-500">{e._count.guests} guests · {new Date(e.date).toLocaleDateString("en-NG", { dateStyle: "medium" })}</p>
              </div>
              <button
                onClick={() => copy(e.id)}
                disabled={!!busy || e._count.guests === 0}
                className="rounded-lg bg-[#0A2810] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busy === e.id ? "Copying…" : "Copy"}
              </button>
            </div>
          ))}
        </div>
        {msg && (
          <div className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {msg} <button onClick={onDone} className="ml-1 font-semibold underline">Done</button>
          </div>
        )}
        {err && <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
      </div>
    </div>
  );
}
