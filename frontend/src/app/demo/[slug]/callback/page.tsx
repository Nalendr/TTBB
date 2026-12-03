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
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6">
          <h1 className="text-base font-semibold text-red-700">
            SSO Token Exchange Failed
          </h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Back to Portal
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50">
      <p className="text-sm text-slate-600">
        Verifying PKCE authorization code...
      </p>
    </main>
  );
}

export default function DemoCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <CallbackHandler />
    </Suspense>
  );
}
