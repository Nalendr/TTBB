"use client";

import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./icons";

type ThemeMode = "light" | "dark";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const current =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(current);
    setMounted(true);
  }, []);

  function toggleTheme() {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("nal-theme", next);
    } catch {
      // Ignore storage access errors in locked-down browsers
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={`nal-btn-secondary inline-flex h-9 w-9 items-center justify-center p-0 ${className}`}
    >
      {mounted && theme === "dark" ? (
        <SunIcon className="h-4 w-4 text-[#caff33] transition-transform duration-200 hover:rotate-45" />
      ) : (
        <MoonIcon className="h-4 w-4 transition-transform duration-200 hover:-rotate-12" />
      )}
    </button>
  );
}
