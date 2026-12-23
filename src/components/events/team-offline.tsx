"use client";

// Registers the service worker that keeps the team page available offline.
import { useEffect, useState } from "react";
import { enableOffline } from "@/lib/offline";

export function TeamOffline() {
  const [state, setState] = useState<"checking" | "ready" | "unsupported">("checking");

  useEffect(() => {
    enableOffline("/team/").then((ok) => setState(ok ? "ready" : "unsupported"));
  }, []);

  if (state === "unsupported") return null;
  return (
    <p className="text-center text-xs text-stone-500">
      {state === "ready" ? "✓ Saved on this phone. This page will open without internet." : "Saving for offline use…"}
    </p>
  );
}
