// src/app/checkin/[slug]/page.tsx
// Door scanner. Works with no signal: it keeps a copy of the guest list on the phone,
// admits guests from that copy, saves each scan, and uploads them when the phone is back online.
"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CameraScanner } from "@/components/checkin/camera-scanner";
import { QrCode, CheckCircle, XCircle, AlertCircle, Loader2, RotateCcw, Lock, Wifi, WifiOff, Search, Users, CloudUpload } from "lucide-react";
import { extractCode } from "@/utils/scan";
import { enableOffline } from "@/lib/offline";

type RosterGuest = {
  id: string; n: string; p: string; s: "PENDING" | "CONFIRMED" | "DECLINED";
  c: string | null; q: number | null; ph: string | null; z: number; a: number;
};
type Pending = { id: string; code: string; count: number; at: number; name: string };
type GuestInfo = { name: string; seatNumber?: number; photo?: string | null; partySize?: number; admitted?: number };
type CheckinResult = {
  status: "success" | "already_checked_in" | "invalid" | "declined" | "unauthorized" | "party";
  message: string;
  guest?: GuestInfo;
  savedOffline?: boolean;
};

const rosterKey = (slug: string) => `inv_roster_${slug}`;
const pendingKey = (slug: string) => `inv_pending_${slug}`;
function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function GuestPhoto({ src, name }: { src?: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  const initials = name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} onError={() => setBroken(true)} className="h-56 w-56 rounded-3xl object-cover shadow-lg" />;
  }
  return (
    <div className="flex h-56 w-56 flex-col items-center justify-center rounded-3xl bg-stone-100 text-stone-400">
      <span className="text-7xl font-bold">{initials}</span>
      <span className="mt-2 text-xs text-stone-500">No photo available: check ID</span>
    </div>
  );
}

export default function CheckinPage() {
  const { slug } = useParams<{ slug: string }>();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CheckinResult | null>(null);
  const [roster, setRoster] = useState<RosterGuest[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [clashes, setClashes] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [party, setParty] = useState<{ code: string; guest: GuestInfo; remaining: number } | null>(null);
  const [denied, setDenied] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef<string | null>(null);
  const rosterRef = useRef<RosterGuest[]>([]);
  const pendingRef = useRef<Pending[]>([]);
  const syncingRef = useRef(false);

  const authHeaders = (): Record<string, string> => (keyRef.current ? { "x-checkin-key": keyRef.current } : {});

  const setRosterBoth = (r: RosterGuest[]) => { rosterRef.current = r; setRoster(r); save(rosterKey(slug), r); };
  const setPendingBoth = (p: Pending[]) => { pendingRef.current = p; setPending(p); save(pendingKey(slug), p); };

  // ── Guest list copy ────────────────────────────────────────────────────────
  const loadRoster = useCallback(async () => {
    try {
      const res = await fetch(`/api/checkin/roster?slug=${encodeURIComponent(slug)}`, { headers: authHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        setDenied(data.error ?? "You don't have access to this scanner.");
        return;
      }
      if (!res.ok || !Array.isArray(data.guests)) return;
      // Scans still waiting to upload must keep counting.
      const waiting = new Map<string, number>();
      for (const p of pendingRef.current) waiting.set(p.code.toUpperCase(), (waiting.get(p.code.toUpperCase()) ?? 0) + p.count);
      const merged: RosterGuest[] = (data.guests as RosterGuest[]).map((g) =>
        g.c && waiting.has(g.c.toUpperCase()) ? { ...g, a: Math.min(g.z, g.a + (waiting.get(g.c.toUpperCase()) ?? 0)) } : g
      );
      setRosterBoth(merged);
    } catch {
      /* offline: keep the saved copy */
    }
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Upload scans made offline ──────────────────────────────────────────────
  const syncPending = useCallback(async () => {
    if (syncingRef.current || pendingRef.current.length === 0 || !navigator.onLine) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const batch = pendingRef.current.slice(0, 200);
      const res = await fetch("/api/checkin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ slug, scans: batch.map(({ id, code, count, at }) => ({ id, code, count, at })) }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const done = new Set<string>();
      const clash: string[] = [];
      for (const r of data.results ?? []) {
        if (r.status === "error") continue; // try again later
        done.add(r.id);
        if (r.status === "already_checked_in" || r.status === "invalid" || r.status === "declined") {
          const p = batch.find((b) => b.id === r.id);
          clash.push(`${r.name ?? p?.name ?? "A guest"}: ${r.message}`);
        }
      }
      setPendingBoth(pendingRef.current.filter((p) => !done.has(p.id)));
      if (clash.length) setClashes((c) => [...c, ...clash]);
      await loadRoster();
    } catch {
      /* stay queued */
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [slug, loadRoster]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Start up ───────────────────────────────────────────────────────────────
  useEffect(() => {
    keyRef.current = new URLSearchParams(window.location.search).get("key");
    const r = load<RosterGuest[]>(rosterKey(slug), []);
    const p = load<Pending[]>(pendingKey(slug), []);
    rosterRef.current = r; pendingRef.current = p;
    setRoster(r); setPending(p);
    setOnline(navigator.onLine);

    const on = () => { setOnline(true); syncPending(); };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    (async () => {
      if (navigator.onLine) { await loadRoster(); await syncPending(); }
      setReady(true);
      enableOffline("/checkin/").then(setOfflineReady);
    })();
    inputRef.current?.focus();

    // Keep the list fresh (other scanners' check-ins) and retry uploads.
    const t = setInterval(() => {
      if (!navigator.onLine) return;
      if (pendingRef.current.length) syncPending(); else loadRoster();
    }, 30000);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); clearInterval(t); };
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => {
    let inside = 0, expected = 0;
    for (const g of roster) { inside += g.a; expected += g.z; }
    return { inside, expected };
  }, [roster]);

  // ── Admit a guest ──────────────────────────────────────────────────────────
  const markLocal = (c: string, admitted: number) => {
    const next = rosterRef.current.map((g) => (g.c && g.c.toUpperCase() === c.toUpperCase() ? { ...g, a: Math.max(g.a, Math.min(g.z, admitted)) } : g));
    setRosterBoth(next);
  };

  const checkLocally = (c: string, count?: number): CheckinResult => {
    const g = rosterRef.current.find((x) => x.c && x.c.toUpperCase() === c.toUpperCase());
    if (!g) {
      return { status: "invalid", message: "This code isn't on the saved guest list. If the guest confirmed very recently, reconnect to refresh the list." };
    }
    const info = (a: number): GuestInfo => ({ name: g.n, seatNumber: g.q ?? undefined, photo: g.ph, partySize: g.z, admitted: a });
    const remaining = g.z - g.a;
    if (remaining <= 0) {
      return { status: "already_checked_in", message: g.z > 1 ? `All ${g.z} people from this party are already in.` : "Already checked in.", guest: info(g.a) };
    }
    if (g.z > 1 && count == null) {
      return { status: "party", message: g.a > 0 ? `${g.a} of ${g.z} already in.` : `This card admits ${g.z} people.`, guest: info(g.a) };
    }
    const n = g.z > 1 ? Math.min(Math.max(1, Math.floor(count ?? remaining)), remaining) : 1;
    setPendingBoth([...pendingRef.current, { id: uid(), code: g.c!, count: n, at: Date.now(), name: g.n }]);
    markLocal(g.c!, g.a + n);
    return {
      status: "success",
      message: g.z > 1 ? `${n} admitted (${g.a + n} of ${g.z} in). Saved on this phone.` : "Saved on this phone. It uploads when you're back online.",
      guest: info(g.a + n),
      savedOffline: true,
    };
  };

  const showOutcome = (o: CheckinResult, c: string) => {
    if (o.status === "party" && o.guest) {
      setParty({ code: c, guest: o.guest, remaining: (o.guest.partySize ?? 1) - (o.guest.admitted ?? 0) });
      return;
    }
    setParty(null);
    setResult(o);
  };

  const handleCheckin = async (scanCode?: string, count?: number) => {
    const c = extractCode(scanCode ?? code.trim().toUpperCase());
    if (!c) return;
    setLoading(true);
    setResult(null);

    let outcome: CheckinResult | null = null;
    if (navigator.onLine) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const res = await fetch("/api/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ slug, code: c, count }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        const data = await res.json();
        if (data.status === "unauthorized") { setDenied(data.message); setLoading(false); return; }
        if (res.status >= 500) throw new Error("server");
        outcome = data;
        if (data.guest && (data.status === "success" || data.status === "already_checked_in" || data.status === "party")) {
          markLocal(c, data.guest.admitted ?? 0);
        }
      } catch {
        outcome = null; // no signal or too slow: use the saved list
      }
    }
    if (!outcome) outcome = checkLocally(c, count);

    showOutcome(outcome, c);
    setCode("");
    setLoading(false);
    setQuery("");
    setTimeout(() => inputRef.current?.focus(), 500);
  };

  const closeResult = () => { setResult(null); setTimeout(() => inputRef.current?.focus(), 100); };

  // Successful check-ins close on their own so staff can keep scanning.
  useEffect(() => {
    if (result?.status !== "success") return;
    const t = setTimeout(() => setResult(null), 6000);
    return () => clearTimeout(t);
  }, [result]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return roster.filter((g) => g.n.toLowerCase().includes(q) || (/^\d{2,}$/.test(q) && g.p.includes(q))).slice(0, 8);
  }, [query, roster]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#0A2810] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#D4A843]" />
      </div>
    );
  }

  if (denied) {
    return (
      <div className="min-h-screen bg-[#0A2810] text-white flex items-center justify-center p-6">
        <div className="max-w-sm text-center space-y-4">
          <Lock className="h-10 w-10 text-[#D4A843] mx-auto" />
          <p className="text-xl font-bold">Check-in is restricted</p>
          <p className="text-sm text-white/70">{denied}</p>
          <Link
            href={`/sign-in?redirect_url=${encodeURIComponent(`/checkin/${slug}`)}`}
            className="inline-block rounded-xl bg-[#D4A843] px-5 py-3 text-sm font-bold text-[#0A2810] hover:bg-[#e6b84d]"
          >
            Organiser sign in
          </Link>
        </div>
      </div>
    );
  }

  const noList = roster.length === 0;

  return (
    <div className="min-h-screen bg-[#0A2810] text-white flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <QrCode className="h-6 w-6 text-[#D4A843]" />
          <div>
            <p className="font-bold text-lg">Check-In Scanner</p>
            <p className="text-xs text-white/60">{slug}</p>
          </div>
        </div>
        <button onClick={() => { loadRoster(); syncPending(); }} className="text-white/60 hover:text-white transition-colors" aria-label="Refresh">
          <RotateCcw className="h-5 w-5" />
        </button>
      </div>

      {/* Connection status */}
      <div className={`px-6 py-2 text-xs flex items-center justify-between gap-3 ${online ? "bg-white/5 text-white/70" : "bg-amber-500/20 text-amber-200"}`}>
        <span className="flex items-center gap-2">
          {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {online
            ? offlineReady ? "Online · saved for offline use" : "Online"
            : noList ? "Offline · no guest list saved on this phone" : "Offline · scanning from the saved guest list"}
        </span>
        {pending.length > 0 && (
          <button onClick={syncPending} disabled={!online || syncing} className="flex items-center gap-1.5 rounded-full bg-[#D4A843] px-3 py-1 font-bold text-[#0A2810] disabled:opacity-50">
            {syncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <CloudUpload className="h-3 w-3" />}
            {pending.length} to upload
          </button>
        )}
      </div>

      {clashes.length > 0 && (
        <div className="mx-6 mt-4 rounded-xl bg-red-500/20 border border-red-400/40 p-4 text-sm">
          <p className="font-bold text-red-100">Check these guests: another scanner already admitted them</p>
          <ul className="mt-2 list-disc pl-5 text-red-100/90">{clashes.slice(0, 6).map((c, i) => <li key={i}>{c}</li>)}</ul>
          <button onClick={() => setClashes([])} className="mt-3 text-xs underline text-red-100">Dismiss</button>
        </div>
      )}

      {/* Stats (people, not cards) */}
      <div className="grid grid-cols-2 gap-4 p-6">
        <div className="rounded-2xl bg-white/10 p-5 text-center">
          <p className="text-4xl font-bold text-[#D4A843]">{totals.inside}</p>
          <p className="text-sm text-white/70 mt-1">Checked In</p>
        </div>
        <div className="rounded-2xl bg-white/10 p-5 text-center">
          <p className="text-4xl font-bold">{totals.expected}</p>
          <p className="text-sm text-white/70 mt-1">Expected people</p>
        </div>
      </div>

      <div className="px-6 mb-6">
        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-[#D4A843] transition-all duration-500" style={{ width: totals.expected > 0 ? `${Math.min(100, (totals.inside / totals.expected) * 100)}%` : "0%" }} />
        </div>
        <p className="text-xs text-white/50 mt-2 text-right">
          {totals.expected > 0 ? Math.round((totals.inside / totals.expected) * 100) : 0}% attendance
        </p>
      </div>

      {/* Scanner input */}
      <div className="px-6 mb-6">
        <div className="rounded-2xl bg-white/10 p-6 space-y-4">
          <CameraScanner paused={loading || !!result || !!party} onCode={(c) => handleCheckin(c)} />
          <p className="text-sm font-medium text-white/80 pt-2">Or type the code / use a USB scanner</p>
          <div className="flex gap-3">
            <input
              ref={inputRef}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter") handleCheckin(); }}
              placeholder="e.g. INV-A3X7P2KQ"
              className="flex-1 rounded-xl bg-white/10 border border-white/20 px-4 py-3 text-sm font-mono text-white placeholder:text-white/30 outline-none focus:border-[#D4A843] focus:ring-2 focus:ring-[#D4A843]/20"
            />
            <button
              onClick={() => handleCheckin()}
              disabled={loading || !code.trim()}
              className="rounded-xl bg-[#D4A843] px-5 py-3 text-sm font-bold text-[#0A2810] hover:bg-[#e6b84d] disabled:opacity-50 transition-colors"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check In"}
            </button>
          </div>
        </div>
      </div>

      {/* Find a guest by name or last digits of phone: for lost cards or failed scans */}
      <div className="px-6 mb-10">
        <div className="rounded-2xl bg-white/10 p-6 space-y-3">
          <p className="text-sm font-medium text-white/80 flex items-center gap-2"><Search className="h-4 w-4" /> Can&apos;t scan? Find the guest</p>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a name or the last 4 digits of the phone"
            disabled={noList}
            className="w-full rounded-xl bg-white/10 border border-white/20 px-4 py-3 text-sm text-white placeholder:text-white/30 outline-none focus:border-[#D4A843] disabled:opacity-50"
          />
          {noList && <p className="text-xs text-white/50">Connect once to download the guest list.</p>}
          {matches.length > 0 && (
            <ul className="divide-y divide-white/10 rounded-xl bg-white/5">
              {matches.map((g) => {
                const can = g.s === "CONFIRMED" && g.c && g.a < g.z;
                return (
                  <li key={g.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{g.n}</p>
                      <p className="text-xs text-white/60">
                        •••• {g.p}
                        {g.z > 1 ? ` · party of ${g.z} (${g.a} in)` : ""}
                        {g.q ? ` · seat ${g.q}` : ""}
                      </p>
                    </div>
                    {can ? (
                      <button onClick={() => handleCheckin(g.c!)} className="rounded-lg bg-[#D4A843] px-3 py-2 text-xs font-bold text-[#0A2810]">Check in</button>
                    ) : (
                      <span className="text-xs text-white/60">
                        {g.s === "DECLINED" ? "Declined" : g.s === "PENDING" ? "Not confirmed" : "Already in"}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {query.trim().length >= 2 && matches.length === 0 && !noList && <p className="text-xs text-white/50">No guest found with that name or number.</p>}
        </div>
      </div>

      {/* Party picker */}
      {party && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4" onClick={() => setParty(null)}>
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-stone-900" onClick={(e) => e.stopPropagation()}>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-stone-400"><Users className="h-4 w-4" /> Party of {party.guest.partySize}</p>
            <p className="mt-1 text-2xl font-bold">{party.guest.name}</p>
            <p className="mt-1 text-sm text-stone-500">
              {(party.guest.admitted ?? 0) > 0 ? `${party.guest.admitted} already in. ` : ""}How many are coming in now?
            </p>
            <div className="mt-5 grid grid-cols-4 gap-2">
              {Array.from({ length: Math.min(party.remaining, 12) }, (_, i) => i + 1).map((n) => (
                <button key={n} onClick={() => handleCheckin(party.code, n)} className="rounded-xl bg-stone-100 py-4 text-xl font-bold hover:bg-stone-200">{n}</button>
              ))}
            </div>
            <button onClick={() => handleCheckin(party.code, party.remaining)} className="mt-4 w-full rounded-2xl bg-[#0A2810] py-4 text-lg font-bold text-white">
              Admit all {party.remaining}
            </button>
            <button onClick={() => setParty(null)} className="mt-2 w-full py-2 text-sm text-stone-500">Cancel</button>
          </div>
        </div>
      )}

      {/* Result: full-screen pop-up so door staff can read it at a glance */}
      {result && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ background: result.status === "success" ? "#059669" : result.status === "already_checked_in" ? "#D97706" : "#DC2626" }}
          onClick={closeResult}
        >
          <div className="px-6 pt-10 pb-6 text-center text-white">
            <div className="flex justify-center">
              {result.status === "success" && <CheckCircle className="h-12 w-12" />}
              {result.status === "already_checked_in" && <AlertCircle className="h-12 w-12" />}
              {(result.status === "invalid" || result.status === "declined") && <XCircle className="h-12 w-12" />}
            </div>
            <p className="mt-3 text-3xl font-extrabold tracking-wide">
              {result.status === "success" && "✓ INVITED: ADMIT"}
              {result.status === "already_checked_in" && "ALREADY CHECKED IN"}
              {result.status === "invalid" && (result.guest ? "✗ NOT CONFIRMED" : "✗ NOT ON GUEST LIST")}
              {result.status === "declined" && "✗ DECLINED"}
            </p>
            <p className="mt-1 text-sm text-white/85">{result.message}</p>
          </div>
          <div className="flex-1 rounded-t-3xl bg-white px-6 pt-8 pb-8 text-center" onClick={(e) => e.stopPropagation()}>
            {result.guest ? (
              <>
                <div className="flex justify-center"><GuestPhoto src={result.guest.photo} name={result.guest.name} /></div>
                <p className="mt-5 text-xs font-bold uppercase tracking-[0.25em] text-stone-400">Full name</p>
                <p className="mt-1 text-3xl font-bold leading-tight text-stone-900">{result.guest.name}</p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  {result.guest.seatNumber ? <span className="inline-block rounded-full bg-stone-900 px-6 py-2 text-lg font-bold text-white">Seat {result.guest.seatNumber}</span> : null}
                  {(result.guest.partySize ?? 1) > 1 ? (
                    <span className="inline-block rounded-full bg-stone-100 px-5 py-2 text-lg font-bold text-stone-800">
                      {result.guest.admitted} of {result.guest.partySize} in
                    </span>
                  ) : null}
                </div>
                {result.status === "success" && <p className="mt-4 text-sm text-stone-500">Compare the photo with the person&apos;s face.</p>}
                {result.savedOffline && <p className="mt-2 text-xs font-semibold text-amber-600">Saved on this phone. It uploads when you&apos;re back online.</p>}
              </>
            ) : (
              <div className="py-8">
                <p className="text-6xl">⛔</p>
                <p className="mt-4 text-lg font-semibold text-stone-900">Do not admit</p>
                <p className="mt-1 text-sm text-stone-500">This code isn&apos;t on the guest list for this event.</p>
              </div>
            )}
            <button onClick={closeResult} className="mt-8 w-full rounded-2xl bg-[#0A2810] py-4 text-lg font-bold text-white">
              Next guest
            </button>
            {result.status === "success" && <p className="mt-2 text-xs text-stone-400">Closes by itself in a few seconds</p>}
          </div>
        </div>
      )}
    </div>
  );
}
