"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { API_URL } from "@/lib/api";

function CallbackHandler() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const searchParams = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const raw = sessionStorage.getItem(`pkce:${slug}`);

    if (!code || !raw) {
      setError("Missing authorization code or PKCE state");
      return;
    }

    const stored = JSON.parse(raw) as {
      state: string;
      verifier: string;
      redirectUri: string;
    };
    sessionStorage.removeItem(`pkce:${slug}`);

    if (stored.state !== state) {
      setError("PKCE state mismatch");
      return;
    }

    fetch(`${API_URL}/api/sso/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        redirect_uri: stored.redirectUri,
        client_id: slug,
        code_verifier: stored.verifier,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { message?: string };
          throw new Error(err.message || `Token exchange failed (${res.status})`);
        }
        return res.json() as Promise<{ access_token: string }>;
      })
      .then((tok) =>
        fetch(`${API_URL}/api/sso/userinfo`, {
          headers: { Authorization: `Bearer ${tok.access_token}` },
        }),
      )
      .then(async (res) => {
        if (!res.ok) throw new Error(`Userinfo failed (${res.status})`);
        return res.json() as Promise<Record<string, unknown>>;
      })
      .then((claims) => {
        sessionStorage.setItem(`module_session:${slug}`, JSON.stringify(claims));
        router.replace(`/demo/${slug}`);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "SSO callback failed");
      });
  }, [slug, searchParams, router]);

  if (error) {
    return (
      <main className="nal-ambient-mesh flex min-h-screen items-center justify-center p-6">
        <div className="nal-card w-full max-w-md border-[3px] p-6 shadow-[var(--shadow-overlay)]">
          <h1 className="pzn-display text-lg text-[var(--status-err-text)]">
            SSO Token Exchange Failed
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">{error}</p>
          <Link
            href="/"
            className="nal-btn-primary mt-4 inline-block px-4 py-2 text-xs"
          >
            Back to Portal
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="nal-ambient-mesh flex min-h-screen items-center justify-center">
      <div className="nal-card px-6 py-4 font-mono text-xs font-bold uppercase tracking-widest text-[var(--text-primary)]">
        Verifying PKCE authorization code...
      </div>
    </main>
  );
}

export default function DemoCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="pzn-raster flex min-h-screen items-center justify-center font-mono text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
          Loading...
        </div>
      }
    >
      <CallbackHandler />
    </Suspense>
  );
}
