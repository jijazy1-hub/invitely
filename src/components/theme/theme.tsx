"use client";

// Light / Dark / System display mode for the signed-in app (dashboard + admin).
// The choice is stored in localStorage and applied as a `dark` class on <html>.
// Public pages (landing, invite, check-in) are intentionally not affected.

import { useEffect, useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";

export type ThemeChoice = "light" | "dark" | "system";
export const THEME_KEY = "invitely-theme";
const EVENT = "invitely-theme-change";

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {}
  return "system";
}

function apply(choice: ThemeChoice) {
  const dark =
    choice === "dark" ||
    (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function setTheme(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {}
  apply(choice);
  window.dispatchEvent(new Event(EVENT));
}

/** Mount once in the dashboard/admin layouts. Applies the theme and removes it when leaving the app. */
export function ThemeProvider() {
  useEffect(() => {
    apply(readChoice());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply(readChoice());
    mq.addEventListener("change", onChange);
    window.addEventListener("storage", onChange);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onChange);
      document.documentElement.classList.remove("dark");
    };
  }, []);
  return null;
}

/** Inline script so the right theme is set before first paint (no white flash). */
export function ThemeScript() {
  const code = `(function(){try{var c=localStorage.getItem("${THEME_KEY}")||"system";var d=c==="dark"||(c==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark")}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}

function useChoice() {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  useEffect(() => {
    setChoice(readChoice());
    const sync = () => setChoice(readChoice());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return choice;
}

/** Compact button: cycles Light → Dark. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const choice = useChoice();
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, [choice]);
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light mode" : "Dark mode"}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-600 transition-colors hover:bg-stone-100 ${className}`}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

/** Three-way selector for the Settings page. */
export function ThemeSelector() {
  const choice = useChoice();
  const opts: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];
  return (
    <div role="radiogroup" aria-label="Display mode" className="grid grid-cols-3 gap-2">
      {opts.map(({ value, label, icon: Icon }) => {
        const active = choice === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(value)}
            className={`flex flex-col items-center gap-1.5 rounded-xl border-2 px-3 py-3 text-sm font-medium transition-colors ${
              active
                ? "border-[#0A2810] bg-[#0A2810]/5 text-[#0A2810]"
                : "border-stone-200 text-stone-600 hover:bg-stone-50"
            }`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
