"use client";

import Link from "next/link";
import { CSSProperties, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { BrandShieldIcon, CheckIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { startSsoLogin } from "@/lib/pkce";

export default function DemoModulePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [claims, setClaims] = useState<Record<string, unknown> | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const raw = sessionStorage.getItem(`module_session:${slug}`);
    if (raw) {
      setClaims(JSON.parse(raw) as Record<string, unknown>);
      setChecked(true);
      return;
    }
    const callback = `${window.location.origin}/demo/${slug}/callback`;
    void startSsoLogin(slug, callback);
  }, [slug]);

  if (!checked || !claims) {
    return (
      <main className="nal-ambient-mesh flex min-h-screen items-center justify-center p-6">
        <div className="nal-card nal-fade-up relative z-10 px-6 py-4 text-sm text-[var(--text-secondary)]">
          Initiating OIDC PKCE handshake for{" "}
          <span className="font-mono font-medium text-[var(--text-primary)]">
            {slug}
          </span>
          ...
        </div>
      </main>
    );
  }

  const summaryRows: Array<[string, string]> = [
    ["Subject (sub)", String(claims.sub ?? "-")],
    ["Email", String(claims.email ?? "-")],
    ["NPK", String(claims.npk ?? "-")],
    ["Name", String(claims.name ?? "-")],
    ["Department", String(claims.department ?? "-")],
    ["Module (aud)", String(claims.module ?? "-")],
    ["Access Level", String(claims.access_level ?? "-")],
    [
      "Roles",
      Array.isArray(claims.roles)
        ? claims.roles.join(", ")
        : String(claims.roles ?? "-"),
    ],
  ];

  return (
    <main className="nal-ambient-mesh min-h-screen px-4 py-10">
      <div className="fixed right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="nal-card nal-fade-up relative z-10 mx-auto max-w-2xl p-6 shadow-[var(--shadow-overlay)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <span className="nal-brand-badge flex h-10 w-10 items-center justify-center rounded-full text-white">
              <BrandShieldIcon className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="nal-heading text-lg text-[var(--text-primary)]">
                  {slug}
                </h1>
                <span
                  style={{
                    backgroundColor: "var(--status-ok-bg)",
                    borderColor: "var(--status-ok-border)",
                    color: "var(--status-ok-text)",
                  }}
                  className="nal-badge inline-flex items-center gap-1 px-2.5 py-0.5 font-mono text-[11px] font-semibold"
                >
                  <CheckIcon className="h-3 w-3" />
                  OIDC Verified
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Target module authenticated via Nal Identity SSO
              </p>
            </div>
          </div>

          <Link href="/" className="nal-btn-secondary px-3.5 py-1.5 text-xs">
            Back to Portal
          </Link>
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-2">
          {summaryRows.map(([k, v], idx) => (
            <div
              key={k}
              style={{ "--stagger-i": idx } as CSSProperties}
              className="nal-stagger rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5"
            >
              <dt className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {k}
              </dt>
              <dd className="mt-0.5 truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
                {v}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-5">
          <div className="mb-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            HTTP 200 · Verified OIDC Claims
          </div>
          <pre className="nal-code-block overflow-x-auto p-4 font-mono text-xs">
            {JSON.stringify(claims, null, 2)}
          </pre>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => {
              sessionStorage.removeItem(`module_session:${slug}`);
              const callback = `${window.location.origin}/demo/${slug}/callback`;
              void startSsoLogin(slug, callback);
            }}
            className="nal-btn-secondary px-3 py-1.5 text-xs"
          >
            Re-authenticate via SSO
          </button>
        </div>
      </div>
    </main>
  );
}
