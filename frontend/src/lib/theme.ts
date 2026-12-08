export type ColorMode = "light" | "dark";
export type StylePreset = "notion" | "workos" | "pzn";

export interface PaletteColors {
  canvas: string;
  primary: string;
  accent: string;
}

export const COLOR_STORAGE_KEY = "nal-theme";
export const STYLE_STORAGE_KEY = "nal-style";
export const PALETTE_STORAGE_KEY = "nal-palette";
const CHANGE_EVENT = "nal-appearance-change";

export const PRESET_PALETTES: Record<
  StylePreset,
  Record<ColorMode, PaletteColors>
> = {
  notion: {
    light: { canvas: "#ffffff", primary: "#191918", accent: "#f1f0ec" },
    dark: { canvas: "#191919", primary: "#ffffff", accent: "#2a2a28" },
  },
  workos: {
    light: { canvas: "#f7f8fc", primary: "#6363f1", accent: "#eceeff" },
    dark: { canvas: "#030520", primary: "#23f0c3", accent: "#222659" },
  },
  pzn: {
    light: { canvas: "#f1ede2", primary: "#1d2cf3", accent: "#caff33" },
    dark: { canvas: "#0e0e0e", primary: "#3b4bff", accent: "#caff33" },
  },
};

const PALETTE_CSS_VARS = [
  "--bg-canvas",
  "--bg-sidebar",
  "--bg-surface",
  "--bg-surface-muted",
  "--bg-surface-hover",
  "--bg-topbar",
  "--border-ink",
  "--border-strong",
  "--border-subtle",
  "--text-primary",
  "--text-secondary",
  "--text-muted",
  "--brand-primary",
  "--brand-primary-hover",
  "--brand-primary-ink",
  "--brand-acid",
  "--brand-acid-ink",
  "--brand-soft",
  "--brand-soft-border",
  "--brand-soft-text",
  "--brand-ring",
];

function parseHex(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function isValidHex(hex: string): boolean {
  return parseHex(hex) !== null;
}

function isDarkColor(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.52;
}

function contrastInk(hex: string): string {
  return isDarkColor(hex) ? "#ffffff" : "#191918";
}

function shiftHex(hex: string, delta: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const clamp = (n: number) => Math.max(0, Math.min(255, n));
  return (
    "#" +
    rgb
      .map((c) => clamp(c + delta).toString(16).padStart(2, "0"))
      .join("")
  );
}

function rgbaHex(hex: string, alpha: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return `rgba(25, 25, 24, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function applyPaletteVars(colors: PaletteColors | null): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (!colors) {
    PALETTE_CSS_VARS.forEach((v) => root.style.removeProperty(v));
    return;
  }

  const { canvas, primary, accent } = colors;
  const darkCanvas = isDarkColor(canvas);
  const style = root.dataset.style ?? "notion";
  const isPzn = style === "pzn";

  root.style.setProperty("--bg-canvas", canvas);
  root.style.setProperty(
    "--bg-topbar",
    darkCanvas ? rgbaHex(canvas, 0.9) : rgbaHex(canvas, 0.92),
  );

  if (darkCanvas) {
    const surface = shiftHex(canvas, 12);
    root.style.setProperty("--bg-surface", surface);
    root.style.setProperty("--bg-sidebar", surface);
    root.style.setProperty("--bg-surface-muted", shiftHex(canvas, 22));
    root.style.setProperty("--bg-surface-hover", shiftHex(canvas, 32));
    root.style.setProperty("--text-primary", "#f5f5f4");
    root.style.setProperty("--text-secondary", "#c7c6c2");
    root.style.setProperty("--text-muted", "#8d8c88");
    root.style.setProperty("--border-ink", isPzn ? "#f1ede2" : shiftHex(canvas, 44));
    root.style.setProperty("--border-strong", isPzn ? "#f1ede2" : shiftHex(canvas, 44));
    root.style.setProperty(
      "--border-subtle",
      isPzn ? "rgba(241,237,226,0.24)" : shiftHex(canvas, 30),
    );
  } else {
    root.style.setProperty("--bg-surface", "#ffffff");
    root.style.setProperty("--bg-sidebar", shiftHex(canvas, -6));
    root.style.setProperty("--bg-surface-muted", shiftHex(canvas, -7));
    root.style.setProperty("--bg-surface-hover", shiftHex(canvas, -14));
    root.style.setProperty(
      "--text-primary",
      style === "workos" ? "#29363d" : "#191918",
    );
    root.style.setProperty(
      "--text-secondary",
      style === "workos" ? "#656b8a" : "#5a5955",
    );
    root.style.setProperty(
      "--text-muted",
      style === "workos" ? "#8f96bd" : "#8b8984",
    );
    root.style.setProperty("--border-ink", isPzn ? "#0e0e0e" : "#e5e4e0");
    root.style.setProperty("--border-strong", isPzn ? "#0e0e0e" : "#dad8d2");
    root.style.setProperty(
      "--border-subtle",
      isPzn ? "rgba(14,14,14,0.24)" : "#e7e6e3",
    );
  }

  root.style.setProperty("--brand-primary", primary);
  root.style.setProperty(
    "--brand-primary-hover",
    shiftHex(primary, isDarkColor(primary) ? 20 : -20),
  );
  root.style.setProperty("--brand-primary-ink", contrastInk(primary));
  root.style.setProperty("--brand-ring", rgbaHex(primary, 0.25));

  root.style.setProperty("--brand-acid", accent);
  root.style.setProperty("--brand-acid-ink", contrastInk(accent));
  root.style.setProperty("--brand-soft", accent);
  root.style.setProperty("--brand-soft-text", contrastInk(accent));
  root.style.setProperty(
    "--brand-soft-border",
    isPzn ? (darkCanvas ? "#f1ede2" : "#0e0e0e") : rgbaHex(primary, 0.28),
  );
}

export function getStoredColorMode(): ColorMode {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function getStoredStylePreset(): StylePreset {
  if (typeof document === "undefined") return "notion";
  const s = document.documentElement.dataset.style;
  if (s === "workos" || s === "pzn") return s;
  return "notion";
}

export function getStoredCustomPalette(): PaletteColors | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PaletteColors>;
    if (
      parsed.canvas &&
      parsed.primary &&
      parsed.accent &&
      isValidHex(parsed.canvas) &&
      isValidHex(parsed.primary) &&
      isValidHex(parsed.accent)
    ) {
      return {
        canvas: parsed.canvas,
        primary: parsed.primary,
        accent: parsed.accent,
      };
    }
  } catch {
    // Ignore malformed palette data
  }
  return null;
}

export function getEffectivePalette(): PaletteColors {
  const custom = getStoredCustomPalette();
  if (custom) return custom;
  return PRESET_PALETTES[getStoredStylePreset()][getStoredColorMode()];
}

export function applyCustomPalette(colors: PaletteColors): void {
  try {
    localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(colors));
  } catch {
    // Ignore storage errors
  }
  applyPaletteVars(colors);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function clearCustomPalette(): void {
  try {
    localStorage.removeItem(PALETTE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  applyPaletteVars(null);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function applyColorMode(mode: ColorMode): void {
  document.documentElement.dataset.theme = mode;
  try {
    localStorage.setItem(COLOR_STORAGE_KEY, mode);
    localStorage.removeItem(PALETTE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in locked-down browsers
  }
  applyPaletteVars(null);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function applyStylePreset(style: StylePreset): void {
  document.documentElement.dataset.style = style;
  try {
    localStorage.setItem(STYLE_STORAGE_KEY, style);
    localStorage.removeItem(PALETTE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in locked-down browsers
  }
  applyPaletteVars(null);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeAppearance(cb: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(CHANGE_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
