"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, MeResponse, UserModule } from "@/lib/api";
import { startSsoLogin } from "@/lib/pkce";

const SOURCE_STYLE: Record<string, string> = {
  RBAC: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CUSTOM_ALLOW: "bg-blue-50 text-blue-700 border-blue-200",
  CUSTOM_DENY: "bg-red-50 text-red-700 border-red-200",
  NO_PERMISSION: "bg-neutral-100 text-neutral-600 border-neutral-200",
  INACTIVE: "bg-amber-50 text-amber-700 border-amber-200",
};

export default function PortalPage() {
  const router = useRouter();
  const [data, setData] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<MeResponse>("/api/auth/me")
      .then(setData)
      .catch(() => router.replace("/login"))
      .finally(() => setLoading(false));
  }, [router]);

  async function handleLogout() {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("module_session:") || k.startsWith("pkce:"))
      .forEach((k) => sessionStorage.removeItem(k));
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  function launchModule(mod: UserModule) {
    const callback = mod.redirect_uris[0];
    if (callback) {
      void startSsoLogin(mod.slug, callback);
    } else {
      window.location.href = mod.base_url;
    }
  }

  if (loading || !data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-50">
        <p className="text-sm text-neutral-500">Checking session...</p>
      </main>
    );
  }

  const isAdmin = data.user.roles.includes("admin");

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-lg font-semibold text-neutral-900">Nal IAM Portal</h1>
            <p className="text-xs text-neutral-500">
              {data.user.name} ({data.user.email}) &middot; Roles:{" "}
              <span className="font-mono">{data.user.roles.join(", ") || "none"}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isAdmin && (
              <Link
                href="/admin"
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
              >
                Admin Console
              </Link>
            )}
            <button
              onClick={handleLogout}
              className="rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-800"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
          Modules &amp; Websites (SSO)
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {data.modules.map((mod) => {
            const { decision } = mod;
            const badgeClass =
              SOURCE_STYLE[decision.source] ?? SOURCE_STYLE.NO_PERMISSION;

            return (
              <div
                key={mod.id}
                className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-neutral-900">{mod.name}</h3>
                    <span
                      className={`rounded border px-2 py-0.5 text-xs font-medium ${badgeClass}`}
                    >
                      {decision.source}
                      {decision.accessLevel ? ` (${decision.accessLevel})` : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-neutral-600">{mod.description}</p>
                  <p className="mt-2 text-xs text-neutral-500">{decision.reason}</p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-3">
                  <span className="font-mono text-xs text-neutral-400">{mod.slug}</span>
                  <button
                    onClick={() => launchModule(mod)}
                    className={
                      decision.allowed
                        ? "rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                        : "rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                    }
                  >
                    {decision.allowed ? "Launch via SSO" : "Test SSO Block"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
