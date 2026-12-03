"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { BrandShieldIcon, CheckIcon } from "@/components/icons";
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
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 text-sm text-slate-600">
          Initiating OIDC PKCE handshake for{" "}
          <span className="font-mono font-medium text-slate-900">{slug}</span>...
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
      Array.isArray(claims.roles) ? claims.roles.join(", ") : String(claims.roles ?? "-"),
    ],
  ];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
              <BrandShieldIcon className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-slate-900">{slug}</h1>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  <CheckIcon className="h-3 w-3" />
                  OIDC Verified
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Target module authenticated via Nal Identity SSO
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Portal
          </Link>
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-2">
          {summaryRows.map(([k, v]) => (
            <div
              key={k}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
            >
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                {k}
              </dt>
              <dd className="mt-0.5 truncate font-mono text-xs font-medium text-slate-900">
                {v}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-5">
          <div className="mb-1.5 text-xs font-medium text-slate-600">
            Raw Verified OIDC Claims
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-4 font-mono text-xs text-slate-100">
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
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Re-authenticate via SSO
          </button>
        </div>
      </div>
    </main>
  );
}
