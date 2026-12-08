"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { CheckIcon, PaletteIcon } from "@/components/icons";
import {
  apiFetch,
  clearCachedMe,
  getCachedMe,
  MeResponse,
  setCachedMe,
} from "@/lib/api";
import {
  applyColorMode,
  applyCustomPalette,
  applyStylePreset,
  clearCustomPalette,
  ColorMode,
  getEffectivePalette,
  getStoredColorMode,
  getStoredCustomPalette,
  getStoredStylePreset,
  isValidHex,
  PaletteColors,
  PRESET_PALETTES,
  StylePreset,
  subscribeAppearance,
} from "@/lib/theme";

const STYLE_OPTIONS: Array<{
  id: StylePreset;
  name: string;
  badge: string;
  summary: string;
  swatches: [string, string, string];
}> = [
  {
    id: "notion",
    name: "Notion Minimalist",
    badge: "Default",
    summary:
      "Crisp pure white paper, warm alabaster #f8f8f7 sidebar, delicate 1px borders, monochrome black pills, and calm editorial hierarchy.",
    swatches: ["#ffffff", "#191918", "#f1f0ec"],
  },
  {
    id: "workos",
    name: "WorkOS Enterprise",
    badge: "Enterprise",
    summary:
      "Cool slate-white surfaces, soft layered depth, Electric Indigo / Dark Navy palette, pill CTAs, and high-legibility tables.",
    swatches: ["#f7f8fc", "#6363f1", "#eceeff"],
  },
  {
    id: "pzn",
    name: "PZN Neo-Brutalist",
    badge: "Editorial",
    summary:
      "Warm bone dot-raster canvas, thick black 2px–3px structural borders, sharp 0px corners, hard offset shadows, and Acid Lime highlights.",
    swatches: ["#f1ede2", "#1d2cf3", "#caff33"],
  },
];

const PALETTE_FIELDS: Array<{
  key: keyof PaletteColors;
  label: string;
  desc: string;
}> = [
  {
    key: "canvas",
    label: "Background Canvas",
    desc: "Page canvas & auto-balanced surface/text contrast",
  },
  {
    key: "primary",
    label: "Primary Accent",
    desc: "Main CTA buttons, active tabs, links & focus rings",
  },
  {
    key: "accent",
    label: "Secondary Accent",
    desc: "Highlight pills, icon chips & active sidebar item",
  },
];

export default function AppearancePage() {
  const router = useRouter();
  const [user, setUser] = useState<MeResponse["user"] | null>(
    () => getCachedMe()?.user ?? null,
  );
  const [loading, setLoading] = useState(() => !getCachedMe());
  const [style, setStyle] = useState<StylePreset>("notion");
  const [mode, setMode] = useState<ColorMode>("light");
  const [palette, setPalette] = useState<PaletteColors>(
    PRESET_PALETTES.notion.light,
  );
  const [draftHex, setDraftHex] = useState<PaletteColors>(
    PRESET_PALETTES.notion.light,
  );
  const [isCustom, setIsCustom] = useState(false);

  const loadUser = useCallback(async () => {
    try {
      const res = await apiFetch<MeResponse>("/api/auth/me");
      setCachedMe(res);
      setUser(res.user);
    } catch {
      clearCachedMe();
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  useEffect(() => {
    const sync = () => {
      const effective = getEffectivePalette();
      setStyle(getStoredStylePreset());
      setMode(getStoredColorMode());
      setPalette(effective);
      setDraftHex(effective);
      setIsCustom(getStoredCustomPalette() !== null);
    };
    sync();
    return subscribeAppearance(sync);
  }, []);

  function updatePaletteColor(key: keyof PaletteColors, rawValue: string) {
    setDraftHex((prev) => ({ ...prev, [key]: rawValue }));
    const normalized = rawValue.startsWith("#") ? rawValue : `#${rawValue}`;
    if (isValidHex(normalized)) {
      const next = { ...palette, [key]: normalized.toLowerCase() };
      setPalette(next);
      setIsCustom(true);
      applyCustomPalette(next);
    }
  }

  async function handleLogout() {
    clearCachedMe();
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("module_session:") || k.startsWith("pkce:"))
      .forEach((k) => sessionStorage.removeItem(k));
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  if (loading || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <p className="text-sm text-[var(--text-muted)]">
          Loading appearance settings...
        </p>
      </main>
    );
  }

  return (
    <AppShell
      user={user}
      title="Theme & Styling"
      subtitle="Switch website visual preset, color mode, and custom 3-color palette — saved in localStorage"
      activeNav="appearance"
      onLogout={handleLogout}
    >
      {/* Style Preset Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="nal-eyebrow">01 / Visual Preset</div>
            <h2 className="nal-heading mt-0.5 text-lg text-[var(--text-primary)]">
              Choose Website Styling
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              applyStylePreset("notion");
              applyColorMode("light");
            }}
            className="nal-btn-secondary px-3.5 py-1.5 text-xs"
          >
            Reset to Default
          </button>
        </div>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {STYLE_OPTIONS.map((opt) => {
            const active = style === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => applyStylePreset(opt.id)}
                className={`nal-card nal-card-interactive flex flex-col justify-between p-5 text-left ${
                  active ? "ring-2 ring-[var(--brand-primary)]" : ""
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--brand-acid)] text-[var(--brand-acid-ink)]">
                        <PaletteIcon className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="nal-heading text-base text-[var(--text-primary)]">
                            {opt.name}
                          </h3>
                          <span className="nal-badge border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                            {opt.badge}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          {opt.swatches.map((hex) => (
                            <span
                              key={hex}
                              style={{ backgroundColor: hex }}
                              className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)]"
                              title={hex}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    {active && (
                      <span
                        style={{
                          backgroundColor: "var(--status-ok-bg)",
                          borderColor: "var(--status-ok-border)",
                          color: "var(--status-ok-text)",
                        }}
                        className="nal-badge inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold"
                      >
                        <CheckIcon className="h-3 w-3" />
                        Active
                      </span>
                    )}
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {opt.summary}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                  <span className="font-mono text-[var(--text-muted)]">
                    data-style=&quot;{opt.id}&quot;
                  </span>
                  <span className="font-semibold text-[var(--brand-primary)]">
                    {active ? "Currently Selected" : "Apply Styling ->"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Color Mode Selector */}
      <section className="nal-card p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="nal-eyebrow">02 / Color Mode</div>
            <h2 className="nal-heading mt-0.5 text-base text-[var(--text-primary)]">
              Light &amp; Dark Appearance
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Works independently with Notion, WorkOS, and PZN presets.
            </p>
          </div>

          <div className="nal-segment flex w-full sm:inline-flex sm:w-auto">
            {(["light", "dark"] as ColorMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => applyColorMode(m)}
                className={`nal-segment-btn flex-1 px-4 py-1.5 text-center text-xs capitalize sm:flex-initial ${
                  mode === m
                    ? "bg-[var(--brand-primary)] text-[var(--brand-primary-ink)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {m} Mode
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Custom 3-Color Palette Editor */}
      <section className="nal-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nal-eyebrow">03 / Custom Palette</div>
            <h2 className="nal-heading mt-0.5 text-base text-[var(--text-primary)]">
              Customize 3 Palette Colors
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Pick any background, primary, and accent colors; text contrast
              adjusts automatically.
            </p>
          </div>

          {isCustom && (
            <button
              type="button"
              onClick={() => clearCustomPalette()}
              className="nal-btn-secondary px-3.5 py-1.5 text-xs"
            >
              Reset Colors
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PALETTE_FIELDS.map((field) => {
            const hexVal = palette[field.key];
            const draftVal = draftHex[field.key];
            const validDraft = isValidHex(
              draftVal.startsWith("#") ? draftVal : `#${draftVal}`,
            );

            return (
              <div
                key={field.key}
                className="flex flex-col justify-between rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`color-${field.key}`}
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {field.label}
                    </label>
                    <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                      {hexVal}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {field.desc}
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <input
                    id={`color-${field.key}`}
                    type="color"
                    value={hexVal}
                    onChange={(e) =>
                      updatePaletteColor(field.key, e.target.value)
                    }
                    aria-label={`${field.label} color picker`}
                    className="h-9 w-12 shrink-0 cursor-pointer rounded-[var(--radius-input)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-0.5"
                  />
                  <input
                    type="text"
                    value={draftVal}
                    onChange={(e) =>
                      updatePaletteColor(field.key, e.target.value)
                    }
                    aria-label={`${field.label} hex code`}
                    placeholder="#6363f1"
                    maxLength={7}
                    className={`nal-input w-full px-2.5 py-1.5 font-mono text-xs ${
                      !validDraft ? "border-red-500" : ""
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Component Preview */}
      <section className="nal-card p-5">
        <div className="nal-eyebrow">04 / Live Preview</div>
        <h2 className="nal-heading mt-0.5 text-base text-[var(--text-primary)]">
          Component &amp; Token Preview
        </h2>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className="nal-btn-primary px-4 py-2 text-xs">
            Primary Action
          </button>
          <button type="button" className="nal-btn-secondary px-4 py-2 text-xs">
            Secondary Action
          </button>
          <button type="button" className="nal-btn-acid px-4 py-2 text-xs">
            Accent Action
          </button>
          <button type="button" className="nal-btn-danger px-4 py-2 text-xs">
            Danger Action
          </button>
          <span
            style={{
              backgroundColor: "var(--status-ok-bg)",
              borderColor: "var(--status-ok-border)",
              color: "var(--status-ok-text)",
            }}
            className="nal-badge px-2.5 py-0.5 text-xs font-semibold"
          >
            Enabled
          </span>
        </div>

        <pre className="nal-code-block mt-4 overflow-x-auto p-4 font-mono text-xs">
          {JSON.stringify(
            {
              storage: "localStorage",
              "nal-style": style,
              "nal-theme": mode,
              "nal-palette": isCustom ? palette : "preset-default",
            },
            null,
            2,
          )}
        </pre>
      </section>
    </AppShell>
  );
}
