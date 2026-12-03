"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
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
      <main className="flex min-h-screen items-center justify-center bg-neutral-50">
        <p className="text-sm text-neutral-600">
          Redirecting to Nal IAM SSO for <span className="font-mono">{slug}</span>...
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl p-8">
      <div className="rounded-xl border border-emerald-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
            SSO Authenticated Module
          </span>
          <Link href="/" className="text-xs text-neutral-600 hover:underline">
            Back to Portal
          </Link>
        </div>
        <h1 className="mt-3 text-xl font-semibold text-neutral-900">{slug}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Verified OIDC claims issued by Nal IAM:
        </p>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-neutral-900 p-4 text-xs text-neutral-100">
          {JSON.stringify(claims, null, 2)}
        </pre>
        <button
          onClick={() => {
            sessionStorage.removeItem(`module_session:${slug}`);
            const callback = `${window.location.origin}/demo/${slug}/callback`;
            void startSsoLogin(slug, callback);
          }}
          className="mt-4 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Re-authenticate via SSO
        </button>
      </div>
    </main>
  );
}
