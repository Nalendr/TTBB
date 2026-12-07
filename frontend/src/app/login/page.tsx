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
    title: "Lorem Ipsum Dolor",
    desc: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.",
  },
  {
    icon: ShieldKeyIcon,
    title: "Consectetur Adipiscing",
    desc: "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi.",
  },
  {
    icon: ActivityIcon,
    title: "Sed Do Eiusmod",
    desc: "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum.",
  },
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
        (nextUrl!.startsWith("/") || nextUrl!.startsWith("http://localhost"));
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
    <main className="nal-ambient-mesh flex min-h-screen items-center justify-center px-4 py-10">
      <div className="fixed right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="nal-card nal-fade-up relative z-10 grid w-full max-w-4xl overflow-hidden shadow-[var(--shadow-overlay)] lg:grid-cols-12">
        {/* Left: Brand & Capability Showcase */}
        <section className="flex flex-col justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-6 sm:p-8 lg:col-span-6 lg:border-r lg:border-b-0">
          <div>
            <div className="flex items-center gap-3">
              <span className="nal-brand-badge flex h-11 w-11 items-center justify-center rounded-xl text-white">
                <BrandShieldIcon className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                  Nal Identity
                </h1>
                <p className="text-xs text-[var(--text-muted)]">
                  Lorem ipsum dolor sit amet
                </p>
              </div>
            </div>

            <p className="mt-5 max-w-prose text-sm leading-relaxed text-[var(--text-secondary)]">
              Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do
              eiusmod tempor incididunt ut labore et dolore magna aliqua.
            </p>

            <ul className="mt-6 hidden space-y-4 sm:block">
              {CAPABILITIES.map((cap) => {
                const IconComp = cap.icon;
                return (
                  <li key={cap.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
                      <IconComp className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {cap.title}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                        {cap.desc}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="mt-6 hidden items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--text-muted)] lg:flex">
            <span className="inline-flex items-center gap-2 font-medium text-[var(--text-secondary)]">
              <span className="nal-pulse-dot h-2 w-2 rounded-full bg-emerald-500" />
              Lorem ipsum dolor sit amet
            </span>
            <span className="font-mono">CONSECTETUR · ELIT</span>
          </div>
        </section>

        {/* Right: Sign-In Form */}
        <section className="flex flex-col justify-center bg-[var(--bg-surface)] p-6 sm:p-8 lg:col-span-6">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              Sign in to Default Directory
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Use your corporate email address or employee NPK.
            </p>
          </div>

          {nextUrl && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 py-2.5 text-xs text-[var(--brand-soft-text)]">
              <LockIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Sign in required to continue via Single Sign-On.</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Work email or NPK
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
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="text-xs font-medium text-[var(--brand-soft-text)] hover:underline"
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
                className="nal-fade-up rounded-xl border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs font-medium text-[var(--status-err-text)]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="nal-btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Development sandbox quick-fill
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@nal.local");
                  setPassword("Admin123!");
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-2 text-left text-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-soft-border)] hover:bg-[var(--bg-surface-hover)]"
              >
                <div className="font-medium text-[var(--text-primary)]">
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
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-2 text-left text-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--brand-soft-border)] hover:bg-[var(--bg-surface-hover)]"
              >
                <div className="font-medium text-[var(--text-primary)]">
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
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
          Loading sign-in...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
