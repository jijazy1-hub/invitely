"use client";

// Registers the service worker that keeps the team page available offline.
import { useEffect, useState } from "react";

export function TeamOffline() {
  const [state, setState] = useState<"checking" | "ready" | "unsupported">("checking");

  useEffect(() => {
    if (!("serviceWorker" in navigator)) { setState("unsupported"); return; }
    navigator.serviceWorker
      .register("/team-sw.js", { scope: "/team/" })
      .then(() => navigator.serviceWorker.ready)
      .then(() => setState("ready"))
      .catch(() => setState("unsupported"));
  }, []);

  if (state === "unsupported") return null;
  return (
    <p className="text-center text-xs text-stone-500">
      {state === "ready" ? "✓ Saved on this phone. This page will open without internet." : "Saving for offline use…"}
    </p>
  );
}
