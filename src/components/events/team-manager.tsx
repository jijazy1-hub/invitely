"use client";

// src/components/events/team-manager.tsx
// Organiser screen: add/edit/remove key contacts and share the offline-friendly team link.
import { useState } from "react";
import { Phone, Trash2, Pencil, Plus, Loader2, Share2, Link2, X } from "lucide-react";
import CopyButton from "@/components/events/copy-button";
import { CONTACT_ROLES, whatsappDigits } from "@/utils/contacts";

type Contact = { id: string; name: string; role: string; phone: string; notes: string | null };
const empty = { name: "", role: "", phone: "", notes: "" };

const inputCls =
  "w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-[#0A2810]";

export function TeamManager({
  eventId, eventName, teamUrl, initial,
}: { eventId: string; eventName: string; teamUrl: string | null; initial: Contact[] }) {
  const [contacts, setContacts] = useState<Contact[]>(initial);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const base = `/api/events/${eventId}/contacts`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(base, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { id: editing, ...form } : form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save. Please try again.");
      setContacts((cur) =>
        editing ? cur.map((c) => (c.id === editing ? data.contact : c)) : [...cur, data.contact]
      );
      setForm(empty);
      setEditing(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Remove this contact?")) return;
    const res = await fetch(`${base}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setContacts((cur) => cur.filter((c) => c.id !== id));
      if (editing === id) { setEditing(null); setForm(empty); }
    }
  }

  function startEdit(c: Contact) {
    setEditing(c.id);
    setForm({ name: c.name, role: c.role, phone: c.phone, notes: c.notes ?? "" });
    setError(null);
  }

  const shareText = `Team contacts & details for ${eventName}: ${teamUrl ?? ""}`;

  return (
    <div className="space-y-6">
      {/* Share link */}
      <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-stone-900"><Link2 className="h-4 w-4" /> Team link</h2>
        {teamUrl ? (
          <>
            <div className="flex items-center gap-3 rounded-lg bg-stone-50 border border-stone-200 px-4 py-3">
              <span className="text-sm font-mono text-stone-700 flex-1 truncate">{teamUrl}</span>
              <CopyButton text={teamUrl} />
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[#0A2810] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0f3515]"
              >
                <Share2 className="h-4 w-4" /> Share on WhatsApp
              </a>
            </div>
            <p className="text-xs text-stone-500">
              Anyone with this link can see the event details and these contacts, so share it only with your team.
              Ask them to open it once while they have data. It then opens on their phone with no signal.
            </p>
          </>
        ) : (
          <p className="text-sm text-amber-700">Link unavailable: the server has no secret configured (set CHECKIN_SECRET).</p>
        )}
      </div>

      {/* Form */}
      <form onSubmit={save} className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-stone-900">{editing ? "Edit contact" : "Add a contact"}</h2>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm(empty); setError(null); }}
              className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-800">
              <X className="h-3.5 w-3.5" /> Cancel edit
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={inputCls} placeholder="Name, e.g. Tunde Bakare" value={form.name} maxLength={80}
            onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input className={inputCls} placeholder="Role, e.g. MC" list="contact-roles" value={form.role} maxLength={60}
            onChange={(e) => setForm({ ...form, role: e.target.value })} required />
          <datalist id="contact-roles">{CONTACT_ROLES.map((r) => <option key={r} value={r} />)}</datalist>
          <input className={inputCls} placeholder="Phone, e.g. 08012345678" inputMode="tel" value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
          <input className={inputCls} placeholder="Note (optional), e.g. arrives 2pm" value={form.notes} maxLength={200}
            onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-[#0A2810] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0f3515] disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {editing ? "Save changes" : "Add contact"}
        </button>
      </form>

      {/* List */}
      <div className="rounded-xl border border-stone-200 bg-white">
        {contacts.length === 0 ? (
          <p className="p-6 text-sm text-stone-500">No contacts yet. Add your MC, caterer, photographer and anyone else who needs to be reachable on the day.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {contacts.map((c) => (
              <li key={c.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-stone-900 truncate">{c.name}</p>
                  <p className="text-xs text-stone-500">{c.role}{c.notes ? ` · ${c.notes}` : ""}</p>
                </div>
                <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 text-sm text-stone-700 hover:text-stone-900">
                  <Phone className="h-4 w-4" /> {c.phone}
                </a>
                {whatsappDigits(c.phone) && (
                  <a href={`https://wa.me/${whatsappDigits(c.phone)}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-emerald-700 hover:underline">WhatsApp</a>
                )}
                <button onClick={() => startEdit(c)} aria-label="Edit" className="text-stone-400 hover:text-stone-800"><Pencil className="h-4 w-4" /></button>
                <button onClick={() => remove(c.id)} aria-label="Remove" className="text-stone-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
