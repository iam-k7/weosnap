"use client";

import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");

/** Apply and remember the theme (also used by voice commands). */
export function setTheme(mode: "dark" | "light") {
  document.documentElement.classList.toggle("dark", mode === "dark");
  try {
    localStorage.theme = mode;
  } catch {}
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return (
    <button onClick={() => setTheme(dark ? "light" : "dark")} aria-pressed={dark} className={className}>
      {dark ? "Light mode" : "Dark mode"}
    </button>
  );
}
