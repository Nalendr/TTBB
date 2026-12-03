"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import {
  CloseIcon,
  ExternalLinkIcon,
  LockIcon,
  SearchIcon,
} from "@/components/icons";
import { AccessLevel, apiFetch, MeResponse, UserModule } from "@/lib/api";
import { startSsoLogin } from "@/lib/pkce";

type FilterMode = "all" | "authorized" | "restricted";

interface MyRequestSummary {
  id: string;
  module_id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
}

const SOURCE_META: Record<string, { label: string; cls: string }> = {
  RBAC: {
    label: "RBAC",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  CUSTOM_ALLOW: {
    label: "Custom Allow",
    cls: "border-blue-200 bg-blue-50 text-blue-700",
  },
  CUSTOM_DENY: {
    label: "Custom Deny",
    cls: "border-red-200 bg-red-50 text-red-700",
  },
  NO_PERMISSION: {
    label: "Restricted",
    cls: "border-slate-200 bg-slate-100 text-slate-600",
  },
  INACTIVE: {
    label: "Disabled",
    cls: "border-amber-200 bg-amber-50 text-amber-700",
  },
};

export default function PortalPage() {
  const router = useRouter();
  const [data, setData] = useState<MeResponse | null>(null);
  const [pendingModIds, setPendingModIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");

  const [requestTarget, setRequestTarget] = useState<UserModule | null>(null);
  const [reqLevel, setReqLevel] = useState<AccessLevel>("read");
  const [reqReason, setReqReason] = useState("");
  const [reqError, setReqError] = useState("");

  const loadPortal = useCallback(async () => {
    try {
      const [meRes, reqRes] = await Promise.all([
        apiFetch<MeResponse>("/api/auth/me"),
        apiFetch<MyRequestSummary[]>("/api/auth/access-requests"),
      ]);
      setData(meRes);
      setPendingModIds(
        new Set(
          reqRes
            .filter((r) => r.status === "PENDING")
            .map((r) => r.module_id),
        ),
      );
    } catch {
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  async function handleLogout() {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("module_session:") || k.startsWith("pkce:"))
      .forEach((k) => sessionStorage.removeItem(k));
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  function launchModule(mod: UserModule) {
    const callback = mod.redirect_uris[0];
    if (callback && callback.startsWith(window.location.origin)) {
      void startSsoLogin(mod.slug, callback);
    } else if (callback && callback.endsWith("/api/auth/sso/callback")) {
      window.location.href = callback.replace(/\/callback$/, "/login");
    } else {
      window.location.href = mod.base_url;
    }
  }

  async function submitAccessRequest(e: FormEvent) {
    e.preventDefault();
    if (!requestTarget) return;
    setReqError("");
    try {
      await apiFetch("/api/auth/access-requests", {
        method: "POST",
        body: JSON.stringify({
          moduleId: requestTarget.id,
          requestedLevel: reqLevel,
          reason: reqReason,
        }),
      });
      setRequestTarget(null);
      setReqLevel("read");
      setReqReason("");
      await loadPortal();
    } catch (err) {
      setReqError(err instanceof Error ? err.message : "Request failed");
    }
  }

  const filteredModules = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.modules.filter((m) => {
      if (filter === "authorized" && !m.decision.allowed) return false;
      if (filter === "restricted" && m.decision.allowed) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [data, search, filter]);

  if (loading || !data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Verifying directory session...</p>
      </main>
    );
  }

  const authorizedCount = data.modules.filter((m) => m.decision.allowed).length;
  const restrictedCount = data.modules.length - authorizedCount;
  const overrideCount = data.modules.filter(
    (m) =>
      m.decision.source === "CUSTOM_ALLOW" ||
      m.decision.source === "CUSTOM_DENY",
  ).length;

  return (
    <AppShell
      user={data.user}
      title="Applications"
      subtitle="Single Sign-On workspace governed by RBAC and user access policies"
      activeNav="apps"
      onLogout={handleLogout}
    >
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Authorized Apps
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">
            {authorizedCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Restricted Apps
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">
            {restrictedCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Assigned Roles
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">
            {data.user.roles.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Policy Overrides
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900">
            {overrideCount}
          </div>
        </div>
      </section>

      <section className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter applications..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          {(
            [
              { key: "all", label: `All (${data.modules.length})` },
              { key: "authorized", label: `Authorized (${authorizedCount})` },
              { key: "restricted", label: `Restricted (${restrictedCount})` },
            ] as Array<{ key: FilterMode; label: string }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                filter === item.key
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredModules.map((mod) => {
          const { decision } = mod;
          const badge = SOURCE_META[decision.source] ?? SOURCE_META.NO_PERMISSION;
          const isPending = pendingModIds.has(mod.id);

          return (
            <div
              key={mod.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold ${
                        decision.allowed
                          ? "bg-blue-50 text-blue-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {mod.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        {mod.name}
                      </h2>
                      <p className="font-mono text-xs text-slate-400">
                        {mod.slug}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}
                  >
                    {badge.label}
                    {decision.accessLevel ? ` · ${decision.accessLevel}` : ""}
                  </span>
                </div>

                <p className="mt-3 text-sm text-slate-600">
                  {mod.description || "Registered OIDC target application"}
                </p>
                <p className="mt-2 text-xs text-slate-500">{decision.reason}</p>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <span className="text-xs text-slate-400">OIDC · PKCE</span>
                {decision.allowed ? (
                  <button
                    type="button"
                    onClick={() => launchModule(mod)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700"
                  >
                    <span>Launch App</span>
                    <ExternalLinkIcon className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    {isPending ? (
                      <span className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700">
                        Pending Review
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setReqError("");
                          setRequestTarget(mod);
                        }}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                      >
                        Request Access
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => launchModule(mod)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      title="Test SSO Policy Enforcement"
                    >
                      <LockIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {filteredModules.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No applications match the current filter.
          </div>
        )}
      </section>

      {requestTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setRequestTarget(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-slate-900">
                Request Access — {requestTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitAccessRequest} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Access Level Needed
                </label>
                <select
                  value={reqLevel}
                  onChange={(e) => setReqLevel(e.target.value as AccessLevel)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="read">read</option>
                  <option value="write">write</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Business Justification
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Why do you need access to this application?"
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {reqError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {reqError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRequestTarget(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
