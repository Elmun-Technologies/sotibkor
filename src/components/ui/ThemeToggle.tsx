"use client";

import { useEffect, useState } from "react";
import { getMessages } from "@/i18n";

type Theme = "light" | "dark";

const t = getMessages();

function currentTheme(): Theme {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(currentTheme());
    // Sahifada bir nechta toggle bor (header, sidebar, drawer) — biri
    // bosilganda qolganlari ham yangilansin.
    const obs = new MutationObserver(() => setTheme(currentTheme()));
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => obs.disconnect();
  }, []);

  const toggle = () => {
    const next: Theme = theme === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      /* localStorage mavjud emas — e'tiborsiz */
    }
    setTheme(next);
  };

  const label = theme === "light" ? t.nav.themeDark : t.nav.themeLight;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t.nav.theme}
      title={label}
      className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground/80 transition-all duration-150 hover:bg-foreground/[.05] active:scale-[0.93]"
    >
      <span aria-hidden className="text-base leading-none">
        {theme === "light" ? "☾" : "☀"}
      </span>
    </button>
  );
}
