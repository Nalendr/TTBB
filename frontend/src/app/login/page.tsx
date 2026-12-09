"use client";

import { CSSProperties, FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ActivityIcon,
  BrandShieldIcon,
  LockIcon,
  ShieldKeyIcon,
} from "@/components/icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { apiFetch, clearCachedMe } from "@/lib/api";

const CAPABILITIES = [
  {
    icon: BrandShieldIcon,
    title: "OIDC PKCE Single Sign-On",
    status: "Enabled",
    desc: "Authorization Code with S256 PKCE handshake and RS256 signed identity tokens across all connected apps.",
  },
  {
    icon: ShieldKeyIcon,
    title: "RBAC & User Policy Overrides",
    status: "Enabled",
    desc: "Role-based permission matrix combined with explicit per-user ALLOW or DENY rules and live trace simulation.",
  },
  {
    icon: ActivityIcon,
    title: "Live Sessions & Audit Trail",
    status: "Enabled",
    desc: "Real-time Redis session inspection, instant revocation, and immutable authentication event logging.",
  },
];

const MARQUEE_ITEMS = [
  "OIDC PKCE S256",
  "RS256 JWT",
  "RBAC MATRIX",
  "CUSTOM OVERRIDES",
  "REDIS SESSIONS",
  "AUDIT LOG",
  "POLICY SIMULATOR",
  "ZERO TRUST SSO",
];

const NOTION_PREVIEW_NAV = ["Applications", "Roles & RBAC", "Audit Log"];

const stagger = (index: number): CSSProperties =>
  ({ "--stagger-i": index }) as CSSProperties;

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [errorKey, setErrorKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [previewPaused, setPreviewPaused] = useState(false);

  useEffect(() => {
    if (previewPaused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setActivePreviewIdx((prev) => (prev + 1) % CAPABILITIES.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [previewPaused]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch<{ user?: { must_change_password?: boolean } }>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        },
      );
      clearCachedMe();
      const hasSafeNext =
        Boolean(nextUrl) &&
        (nextUrl!.startsWith("/") ||
          nextUrl!.startsWith("http://localhost") ||
          nextUrl!.startsWith("http://127.0.0.1"));
      if (res?.user?.must_change_password) {
        const nextQuery = hasSafeNext
          ? `&next=${encodeURIComponent(nextUrl!)}`
          : "";
        router.push(`/profile?forcePasswordChange=1${nextQuery}`);
      } else if (hasSafeNext) {
        window.location.href = nextUrl!;
      } else {
        router.push("/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
      setErrorKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="nal-ambient-mesh flex min-h-screen flex-col justify-between">
      {/* Subtle ambient depth orbs (hidden automatically in PZN & reduced-motion) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="nal-login-orb absolute -top-24 -left-20 h-72 w-72 rounded-full bg-[var(--brand-primary)] opacity-[0.07] blur-3xl" />
        <div
          style={{ animationDelay: "-6s" }}
          className="nal-login-orb absolute -right-20 -bottom-24 h-80 w-80 rounded-full bg-[var(--brand-primary)] opacity-[0.06] blur-3xl"
        />
      </div>

      {/* Unified Sticky Topbar */}
      <header className="nal-shell-header sticky top-0 z-20">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="nal-brand-badge flex h-9 w-9 items-center justify-center rounded-full text-white transition-transform duration-200 hover:scale-105">
              <BrandShieldIcon className="h-4 w-4" />
            </span>
            <span className="nal-heading text-sm sm:text-base text-[var(--text-primary)]">
              Nal Identity
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              style={{
                backgroundColor: "var(--status-ok-bg)",
                borderColor: "var(--status-ok-border)",
                color: "var(--status-ok-text)",
              }}
              className="nal-badge hidden items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold sm:inline-flex"
            >
              <span className="nal-pulse-dot h-2 w-2 rounded-full bg-current" />
              IAM Directory Online
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Split Card */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 items-center px-4 py-8 sm:px-8 lg:py-10">
        <div className="nal-card nal-fade-up grid w-full overflow-hidden lg:grid-cols-12">
          {/* Left Panel: Notion Minimalist Showcase (Default) */}
          <section
            onMouseEnter={() => setPreviewPaused(true)}
            onMouseLeave={() => setPreviewPaused(false)}
            className="only-notion order-2 flex flex-col justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar,var(--bg-surface-muted))] p-6 sm:p-8 lg:order-1 lg:col-span-7 lg:border-t-0 lg:border-r lg:p-10"
          >
            <div>
              <div
                style={stagger(1)}
                className="nal-stagger inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
              >
                <span className="nal-pulse-dot h-1.5 w-1.5 rounded-full bg-[#1b7f4b]" />
                Unified Identity Workspace
              </div>

              <h1
                style={stagger(2)}
                className="nal-stagger mt-4 text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)] sm:text-5xl sm:leading-[1.06]"
              >
                A shared brain for your team and apps.
              </h1>
              <p
                style={stagger(3)}
                className="nal-stagger mt-3 max-w-[46ch] text-sm leading-relaxed text-[var(--text-secondary)]"
              >
                One workspace for Single Sign-On, RBAC permissions, and access
                governance across every internal tool.
              </p>

              {/* Mini Notion Window Preview (tablet/desktop) */}
              <div
                style={stagger(4)}
                className="nal-stagger mt-6 hidden overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] sm:block"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar,var(--bg-surface-muted))] px-3.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                    Nal Directory
                  </span>
                  <span className="text-[10px] font-medium text-[var(--text-muted)]">
                    OIDC · S256
                  </span>
                </div>

                <div className="grid sm:grid-cols-12">
                  <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar,var(--bg-surface-muted))] p-3 sm:col-span-4 sm:border-r sm:border-b-0">
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Workspace
                    </div>
                    <div className="space-y-1 text-xs">
                      {NOTION_PREVIEW_NAV.map((item, idx) => {
                        const isHighlighted = activePreviewIdx === idx;
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => setActivePreviewIdx(idx)}
                            className={`block w-full rounded-md px-2 py-1 text-left transition-colors duration-300 ${
                              isHighlighted
                                ? "bg-[var(--brand-soft)] font-medium text-[var(--brand-soft-text)]"
                                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                            }`}
                          >
                            {item}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="p-4 sm:col-span-8">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      Access Overview
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {CAPABILITIES.slice(0, 2).map((cap, idx) => {
                        const isCardActive = activePreviewIdx % 2 === idx;
                        return (
                          <div
                            key={cap.title}
                            className={`rounded-lg border p-2.5 transition-all duration-300 ${
                              isCardActive
                                ? "border-[var(--brand-soft-border)] bg-[var(--bg-surface)] shadow-xs"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]"
                            }`}
                          >
                            <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                              {cap.title}
                            </div>
                            <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-ok-text)]">
                              {cap.status}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <p
              style={stagger(5)}
              className="nal-stagger notion-serif mt-6 border-t border-[var(--border-subtle)] pt-4 text-xs italic text-[var(--text-muted)]"
            >
              &ldquo;We shape our tools, and thereafter our tools shape us.&rdquo;
            </p>
          </section>

          {/* Left Panel: WorkOS Enterprise Showcase */}
          <section
            onMouseEnter={() => setPreviewPaused(true)}
            onMouseLeave={() => setPreviewPaused(false)}
            className="only-workos order-2 flex flex-col justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-6 sm:p-8 lg:order-1 lg:col-span-7 lg:border-t-0 lg:border-r lg:p-10"
          >
            <div>
              <div style={stagger(1)} className="nal-stagger nal-eyebrow">
                Enterprise IAM &amp; SSO
              </div>
              <h1
                style={stagger(2)}
                className="nal-stagger mt-2 text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl sm:leading-[1.08]"
              >
                <span className="block">Your workspace,</span>
                <span className="workos-hero-gradient block">
                  Enterprise Ready.
                </span>
              </h1>
              <p
                style={stagger(3)}
                className="nal-stagger mt-3 max-w-[46ch] text-sm leading-relaxed text-[var(--text-secondary)]"
              >
                Centralized Single Sign-On, role-based access control, and
                real-time policy enforcement across every internal application.
              </p>

              {/* WorkOS-inspired Feature Toggle Stack */}
              <div className="workos-pinstripes relative mt-6 rounded-2xl p-3 sm:p-4">
                <div className="space-y-2.5">
                  {CAPABILITIES.map((cap, idx) => {
                    const IconComp = cap.icon;
                    const isFocused = activePreviewIdx === idx;
                    return (
                      <div
                        key={cap.title}
                        style={stagger(4 + idx)}
                        onMouseEnter={() => setActivePreviewIdx(idx)}
                        className={`nal-stagger nal-card flex items-center justify-between gap-3 px-4 py-3 transition-all duration-300 ${
                          isFocused
                            ? "-translate-y-0.5 border-[var(--brand-soft-border)]"
                            : ""
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-acid)] text-[var(--brand-acid-ink)] transition-transform duration-300">
                            <IconComp className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {cap.title}
                            </div>
                            <p className="truncate text-[11px] text-[var(--text-muted)]">
                              {cap.desc}
                            </p>
                          </div>
                        </div>
                        <span
                          style={{
                            backgroundColor: "var(--status-ok-bg)",
                            borderColor: "var(--status-ok-border)",
                            color: "var(--status-ok-text)",
                          }}
                          className="nal-badge shrink-0 px-2.5 py-0.5 text-[11px] font-semibold"
                        >
                          {cap.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div
              style={stagger(7)}
              className="nal-stagger mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 font-mono text-[11px] text-[var(--text-muted)]"
            >
              <span>OIDC PKCE (S256) · RS256</span>
              <span>RBAC &amp; Audit Ready</span>
            </div>
          </section>

          {/* Left Panel: PZN Neo-Brutalist Showcase */}
          <section
            onMouseEnter={() => setPreviewPaused(true)}
            onMouseLeave={() => setPreviewPaused(false)}
            className="only-pzn order-2 flex flex-col justify-between border-t-[3px] border-[var(--border-ink)] bg-[var(--bg-canvas)] lg:order-1 lg:col-span-7 lg:border-t-0 lg:border-r-[3px]"
          >
            <div className="p-6 sm:p-8 lg:p-10">
              <span
                style={stagger(1)}
                className="nal-stagger inline-flex items-center gap-2 border-2 border-[var(--border-ink)] bg-[var(--brand-acid)] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#0e0e0e] shadow-[var(--shadow-hard-sm)]"
              >
                <span className="nal-pulse-dot h-2 w-2 rounded-full bg-[#0e0e0e]" />
                Unified Enterprise Access
              </span>

              <h1 className="pzn-display mt-5 text-4xl sm:text-6xl xl:text-[68px]">
                <span
                  style={stagger(2)}
                  className="nal-stagger block text-[var(--text-primary)]"
                >
                  SECURE
                </span>
                <span
                  style={stagger(3)}
                  className="nal-stagger block text-[var(--brand-primary)]"
                >
                  IDENTITY
                </span>
                <span
                  style={stagger(4)}
                  className="nal-stagger pzn-outline-text block"
                >
                  PORTAL!
                </span>
              </h1>

              <p
                style={stagger(5)}
                className="nal-stagger mt-4 max-w-[46ch] text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base"
              >
                Centralized Single Sign-On, role-based access control, and
                real-time policy enforcement for every internal engineering and
                operations application.
              </p>

              <ul className="mt-7 space-y-3.5">
                {CAPABILITIES.map((cap, idx) => {
                  const IconComp = cap.icon;
                  const isFocused = activePreviewIdx === idx;
                  return (
                    <li
                      key={cap.title}
                      style={stagger(5 + idx)}
                      onMouseEnter={() => setActivePreviewIdx(idx)}
                      className={`nal-stagger flex items-start gap-3.5 border-2 border-[var(--border-ink)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-hard-sm)] transition-transform duration-200 ${
                        isFocused ? "-translate-y-0.5" : ""
                      }`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[var(--border-ink)] bg-[var(--brand-acid)] text-[#0e0e0e]">
                        <IconComp className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                          {cap.title}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {cap.desc}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="border-t-[3px] border-[var(--border-ink)] bg-[#0e0e0e] px-6 py-5 text-[#f1ede2] sm:px-8">
              <div className="flex items-center justify-between gap-2 font-mono text-xs font-bold uppercase tracking-widest text-[#caff33]">
                <span>● OIDC · PKCE · RBAC</span>
                <span>POLICY ENFORCED</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#d6d1c4]">
                Every authorization request is evaluated deterministically
                against directory status, user overrides, and role permissions.
              </p>
            </div>
          </section>

          {/* Right Panel: Sign-In Form (appears first on mobile/tablet) */}
          <section className="order-1 flex flex-col justify-center bg-[var(--bg-surface)] p-6 sm:p-8 lg:order-2 lg:col-span-5 lg:p-10">
            <div style={stagger(1)} className="nal-stagger">
              <div className="nal-eyebrow">01 / Directory Auth</div>
              <h2 className="nal-heading mt-1.5 text-2xl text-[var(--text-primary)]">
                Sign in to directory
              </h2>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Use your corporate email address or employee NPK.
              </p>
            </div>

            {nextUrl && (
              <div className="nal-fade-up mt-4 flex items-center gap-2 rounded-[var(--radius-input)] border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 py-2.5 text-xs font-medium text-[var(--brand-soft-text)]">
                <LockIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Sign in required to continue via Single Sign-On.</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div style={stagger(2)} className="nal-stagger">
                <label
                  htmlFor="email"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Work Email or NPK
                </label>
                <input
                  id="email"
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@nal.local or 000255"
                  className="nal-input mt-1.5 w-full px-3 py-2.5 text-sm"
                />
              </div>

              <div style={stagger(3)} className="nal-stagger">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="nal-input mt-1.5 w-full px-3 py-2.5 text-sm"
                />
              </div>

              {error && (
                <div
                  key={errorKey}
                  role="alert"
                  className="nal-shake rounded-[var(--radius-input)] border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs font-semibold text-[var(--status-err-text)]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={stagger(4)}
                className="nal-stagger nal-btn-primary group inline-flex w-full items-center justify-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-50"
              >
                {loading ? (
                  "Signing in..."
                ) : (
                  <>
                    <span>Sign in</span>
                    <span
                      aria-hidden="true"
                      className="inline-block transition-transform duration-150 group-hover:translate-x-1"
                    >
                      -&gt;
                    </span>
                  </>
                )}
              </button>
            </form>

            <div
              style={stagger(5)}
              className="nal-stagger mt-7 border-t border-[var(--border-subtle)] pt-5"
            >
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Dev Sandbox Quick-Fill
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmail("admin@nal.local");
                    setPassword("Admin123!");
                  }}
                  className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-left text-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-soft-border)] hover:bg-[var(--bg-surface-hover)] active:scale-[0.98]"
                >
                  <div className="font-semibold text-[var(--text-primary)]">
                    Portal Admin
                  </div>
                  <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                    admin@nal.local
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmail("alice@nal.local");
                    setPassword("User123!");
                  }}
                  className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-left text-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-soft-border)] hover:bg-[var(--bg-surface-hover)] active:scale-[0.98]"
                >
                  <div className="font-semibold text-[var(--text-primary)]">
                    Alice (Staff)
                  </div>
                  <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                    alice@nal.local
                  </div>
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* PZN Acid-Lime Marquee Strip (visible only in PZN style) */}
      <footer className="only-pzn relative z-10 overflow-hidden border-t-[3px] border-[var(--border-ink)] bg-[#caff33] py-3 text-[#0e0e0e]">
        <div className="pzn-marquee-track font-mono text-xs font-bold uppercase tracking-[0.16em]">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map(
            (item, i) => (
              <span
                key={`${item}-${i}`}
                className="mx-5 inline-flex items-center gap-5"
              >
                <span>{item}</span>
                <span aria-hidden="true">■</span>
              </span>
            ),
          )}
        </div>
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] font-mono text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)]">
          Loading sign-in...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
