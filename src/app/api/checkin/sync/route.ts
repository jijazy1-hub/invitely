// src/app/api/checkin/sync/route.ts
// Uploads check-ins that were made while the scanner had no signal.
// Each scan is applied with the same rules as a live scan. If another scanner already
// admitted that guest, the scan comes back as "already_checked_in" so staff can see the clash.
export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { authorizeCheckin } from "@/lib/checkin-auth";
import { applyCheckin } from "@/lib/checkin-core";
import { extractCode } from "@/utils/scan";

const MAX_SCANS = 500;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const slug = typeof body.slug === "string" ? body.slug : "";
    const scans: any[] = Array.isArray(body.scans) ? body.scans.slice(0, MAX_SCANS) : [];
    if (!slug) return NextResponse.json({ error: "Slug required" }, { status: 400 });

    const access = await authorizeCheckin(req, slug);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

    const results: { id: string; status: string; message: string; name?: string }[] = [];
    for (const s of scans) {
      const id = String(s?.id ?? "");
      const code = typeof s?.code === "string" ? extractCode(s.code) : "";
      if (!id || !code) { results.push({ id, status: "invalid", message: "Bad scan." }); continue; }
      const at = typeof s.at === "number" && Number.isFinite(s.at) ? new Date(s.at) : undefined;
      const count = Number.isFinite(s.count) ? Number(s.count) : null;
      try {
        const out = await applyCheckin({
          eventId: access.eventId, code, count, fillParty: true, at,
          checkedInBy: `${access.checkedInBy}:offline`,
        });
        results.push({ id, status: out.status, message: out.message, name: out.guest?.name });
      } catch (e) {
        console.error("[SYNC] scan failed:", e);
        results.push({ id, status: "error", message: "Server error. Will retry." });
      }
    }
    return NextResponse.json({ results });
  } catch (err) {
    console.error("/api/checkin/sync error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
