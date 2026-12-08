"use client";

import { useEffect, useState } from "react";
import {
  applyColorMode,
  ColorMode,
  getStoredColorMode,
  subscribeAppearance,
} from "@/lib/theme";
import { MoonIcon, SunIcon } from "./icons";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<ColorMode>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const sync = () => setTheme(getStoredColorMode());
    sync();
    setMounted(true);
    return subscribeAppearance(sync);
  }, []);

  function toggleTheme() {
    const next: ColorMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyColorMode(next);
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
        <SunIcon className="h-4 w-4 text-[var(--brand-primary)] transition-transform duration-200 hover:rotate-45" />
      ) : (
        <MoonIcon className="h-4 w-4 transition-transform duration-200 hover:-rotate-12" />
      )}
    </button>
  );
}
