"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ActivityIcon,
  BrandShieldIcon,
  LockIcon,
  ShieldKeyIcon,
} from "@/components/icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { apiFetch } from "@/lib/api";

const CAPABILITIES = [
  {
    icon: BrandShieldIcon,
    title: "OIDC PKCE Single Sign-On",
    desc: "Authorization Code with S256 PKCE handshake and RS256 signed identity tokens across all connected apps.",
  },
  {
    icon: ShieldKeyIcon,
    title: "RBAC & User Policy Overrides",
    desc: "Role-based permission matrix combined with explicit per-user ALLOW or DENY rules and live trace simulation.",
  },
  {
    icon: ActivityIcon,
    title: "Live Sessions & Audit Trail",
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

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="nal-ambient-mesh flex min-h-screen flex-col justify-between">
      {/* PZN-style Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b-[3px] border-[var(--border-ink)] bg-[var(--bg-topbar)]">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="nal-brand-badge flex h-9 w-9 items-center justify-center rounded-full text-white">
              <BrandShieldIcon className="h-4 w-4" />
            </span>
            <span className="pzn-display text-sm sm:text-base text-[var(--text-primary)]">
              Nal Identity
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 border-2 border-[var(--border-ink)] bg-[var(--brand-acid)] px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0e0e0e] sm:inline-flex">
              <span className="nal-pulse-dot h-2 w-2 rounded-full bg-[#0e0e0e]" />
              IAM Directory Online
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Hero + Sign-In Split Grid */}
      <main className="mx-auto flex w-full max-w-[1240px] flex-1 items-center px-4 py-8 sm:px-8 lg:py-10">
        <div className="nal-fade-up grid w-full border-[3px] border-[var(--border-ink)] bg-[var(--bg-surface)] shadow-[var(--shadow-overlay)] lg:grid-cols-12">
          {/* Left: PZN Editorial Hero & Capabilities */}
          <section className="flex flex-col justify-between border-b-[3px] border-[var(--border-ink)] bg-[var(--bg-canvas)] lg:col-span-7 lg:border-r-[3px] lg:border-b-0">
            <div className="p-6 sm:p-8 lg:p-10">
              <span className="inline-flex items-center gap-2 border-2 border-[var(--border-ink)] bg-[var(--brand-acid)] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#0e0e0e] shadow-[var(--shadow-hard-sm)]">
                <span className="h-2 w-2 rounded-full bg-[#0e0e0e]" />
                Unified Enterprise Access
              </span>

              <h1 className="pzn-display mt-5 text-4xl sm:text-6xl xl:text-[68px]">
                <span className="block text-[var(--text-primary)]">SECURE</span>
                <span className="block text-[var(--brand-primary)]">
                  IDENTITY
                </span>
                <span className="pzn-outline-text block">PORTAL!</span>
              </h1>

              <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                Centralized Single Sign-On, role-based access control, and
                real-time policy enforcement for every internal engineering and
                operations application.
              </p>

              <ul className="mt-7 space-y-3.5">
                {CAPABILITIES.map((cap) => {
                  const IconComp = cap.icon;
                  return (
                    <li
                      key={cap.title}
                      className="flex items-start gap-3.5 border-2 border-[var(--border-ink)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-hard-sm)]"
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

            {/* PZN-style Dark Callout Block */}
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

          {/* Right: Sign-In Form */}
          <section className="flex flex-col justify-center bg-[var(--bg-surface)] p-6 sm:p-8 lg:col-span-5 lg:p-10">
            <div>
              <div className="pzn-eyebrow">01 / Directory Auth</div>
              <h2 className="pzn-display mt-1.5 text-2xl text-[var(--text-primary)]">
                Sign In Now
              </h2>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Use your corporate email address or employee NPK.
              </p>
            </div>

            {nextUrl && (
              <div className="mt-4 flex items-center gap-2 border-2 border-[var(--border-ink)] bg-[var(--brand-acid)] px-3 py-2.5 text-xs font-bold text-[#0e0e0e]">
                <LockIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Sign in required to continue via Single Sign-On.</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"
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

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="font-mono text-[11px] font-bold uppercase text-[var(--brand-primary)] hover:underline"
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
                  role="alert"
                  className="nal-fade-up border-2 border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs font-bold text-[var(--status-err-text)]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="nal-btn-primary w-full px-4 py-3 text-xs sm:text-sm disabled:opacity-50"
              >
                {loading ? "Signing in..." : "Sign In ->"}
              </button>
            </form>

            <div className="mt-7 border-t-2 border-[var(--border-ink)] pt-5">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Dev Sandbox Quick-Fill
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEmail("admin@nal.local");
                    setPassword("Admin123!");
                  }}
                  className="nal-btn-secondary px-3 py-2.5 text-left text-xs normal-case"
                >
                  <div className="font-bold uppercase text-[var(--text-primary)]">
                    Portal Admin
                  </div>
                  <div className="truncate font-mono text-[11px] font-normal text-[var(--text-muted)]">
                    admin@nal.local
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmail("alice@nal.local");
                    setPassword("User123!");
                  }}
                  className="nal-btn-secondary px-3 py-2.5 text-left text-xs normal-case"
                >
                  <div className="font-bold uppercase text-[var(--text-primary)]">
                    Alice (Staff)
                  </div>
                  <div className="truncate font-mono text-[11px] font-normal text-[var(--text-muted)]">
                    alice@nal.local
                  </div>
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* PZN Acid-Lime Marquee Strip */}
      <footer className="overflow-hidden border-t-[3px] border-[var(--border-ink)] bg-[var(--brand-acid)] py-3 text-[#0e0e0e]">
        <div className="pzn-marquee-track font-mono text-xs font-bold uppercase tracking-[0.16em]">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map(
            (item, i) => (
              <span key={`${item}-${i}`} className="mx-5 inline-flex items-center gap-5">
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
        <div className="pzn-raster flex min-h-screen items-center justify-center font-mono text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
          Loading sign-in...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
