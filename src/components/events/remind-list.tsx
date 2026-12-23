// src/components/events/remind-list.tsx
// One tap per guest: opens the host's own WhatsApp with the reminder filled in.
"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageCircle, Check, RotateCcw } from "lucide-react";

type G = { id: string; name: string; wa: string | null; status: "PENDING" | "CONFIRMED" | "DECLINED" };

const DEFAULT_MSG =
  "Hello {name}, a gentle reminder to confirm your attendance for {event} on {date} at {venue}. Please tap your invitation here to RSVP: {link}";

export function RemindList({
  eventId, eventName, dateText, venue, link, guests,
}: { eventId: string; eventName: string; dateText: string; venue: string; link: string; guests: G[] }) {
  const sentKey = `inv_reminded_${eventId}`;
  const msgKey = `inv_remind_msg_${eventId}`;
  const [template, setTemplate] = useState(DEFAULT_MSG);
  const [everyone, setEveryone] = useState(false);
  const [sent, setSent] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const s = localStorage.getItem(sentKey);
      if (s) setSent(new Set(JSON.parse(s)));
      const m = localStorage.getItem(msgKey);
      if (m) setTemplate(m);
    } catch {}
  }, [sentKey, msgKey]);

  const persistSent = (next: Set<string>) => {
    setSent(next);
    try { localStorage.setItem(sentKey, JSON.stringify(Array.from(next))); } catch {}
  };

  const list = useMemo(() => guests.filter((g) => (everyone ? g.status !== "DECLINED" : g.status === "PENDING")), [guests, everyone]);
  const noPhone = list.filter((g) => !g.wa).length;
  const todo = list.filter((g) => g.wa && !sent.has(g.id));

  const href = (g: G) => {
    const text = template
      .replaceAll("{name}", g.name.split(" ")[0])
      .replaceAll("{event}", eventName)
      .replaceAll("{date}", dateText)
      .replaceAll("{venue}", venue)
      .replaceAll("{link}", link);
    return `https://wa.me/${g.wa}?text=${encodeURIComponent(text)}`;
  };

  const open = (g: G) => {
    window.open(href(g), "_blank", "noopener,noreferrer");
    persistSent(new Set(sent).add(g.id));
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
        <label className="block">
          <span className="text-sm font-semibold text-stone-800">Message</span>
          <textarea
            value={template}
            onChange={(e) => { setTemplate(e.target.value); try { localStorage.setItem(msgKey, e.target.value); } catch {} }}
            rows={4}
            className="mt-1 w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-[#0A2810]"
          />
        </label>
        <p className="text-xs text-stone-500">Fills in for each guest: {"{name}"} {"{event}"} {"{date}"} {"{venue}"} {"{link}"}</p>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
          Also include guests who already confirmed
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => todo[0] && open(todo[0])}
          disabled={todo.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          <MessageCircle className="h-4 w-4" />
          {todo.length ? `Send to next guest (${todo.length} left)` : "All reminded"}
        </button>
        {sent.size > 0 && (
          <button onClick={() => persistSent(new Set())} className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-800">
            <RotateCcw className="h-3.5 w-3.5" /> Start over
          </button>
        )}
      </div>
      {noPhone > 0 && <p className="text-xs text-amber-700">{noPhone} guest{noPhone === 1 ? "" : "s"} below have a number we can&apos;t open in WhatsApp.</p>}

      <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
        {list.length === 0 && <li className="px-4 py-8 text-center text-sm text-stone-500">Everyone has replied. Nothing to remind.</li>}
        {list.map((g) => (
          <li key={g.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-stone-900">{g.name}</p>
              <p className="text-xs text-stone-500">{g.status === "PENDING" ? "Not replied" : "Confirmed"}</p>
            </div>
            {sent.has(g.id) && <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><Check className="h-3.5 w-3.5" /> Opened</span>}
            {g.wa ? (
              <button onClick={() => open(g)} className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50">
                {sent.has(g.id) ? "Again" : "WhatsApp"}
              </button>
            ) : (
              <span className="text-xs text-stone-400">No WhatsApp number</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
