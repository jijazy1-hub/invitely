// src/lib/offline.ts  (browser only)
// Registers the service worker for an offline-capable page and stores that page and its
// scripts/styles, so reopening it with no signal still works.
export async function enableOffline(scope: "/team/" | "/checkin/"): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;
  try {
    await navigator.serviceWorker.register("/team-sw.js", { scope });
    await navigator.serviceWorker.ready;
    // The first visit loaded its files before the worker took over: fetch them again
    // through the worker so they are saved.
    const urls = new Set<string>([location.href]);
    for (const e of performance.getEntriesByType("resource")) {
      const u = e.name;
      if (u.startsWith(location.origin + "/_next/static/")) urls.add(u);
    }
    await Promise.all([...urls].map((u) => fetch(u, { credentials: "same-origin" }).catch(() => null)));
    return true;
  } catch {
    return false;
  }
}
