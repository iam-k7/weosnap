"use client";

import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
};
const isDark = () => document.documentElement.classList.contains("dark");

export function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const toggle = () => {
    document.documentElement.classList.toggle("dark", !dark);
    try {
      localStorage.theme = dark ? "light" : "dark";
    } catch {}
  };
  return (
    <button onClick={toggle} aria-pressed={dark} className={className}>
      {dark ? "Light mode" : "Dark mode"}
    </button>
  );
}
