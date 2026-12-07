"use client";

import {
  CSSProperties,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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

const SOURCE_META: Record<string, { label: string; style: CSSProperties }> = {
  RBAC: {
    label: "RBAC",
    style: {
      backgroundColor: "var(--status-ok-bg)",
      borderColor: "var(--status-ok-border)",
      color: "var(--status-ok-text)",
    },
  },
  CUSTOM_ALLOW: {
    label: "Custom Allow",
    style: {
      backgroundColor: "var(--brand-soft)",
      borderColor: "var(--brand-soft-border)",
      color: "var(--brand-soft-text)",
    },
  },
  CUSTOM_DENY: {
    label: "Custom Deny",
    style: {
      backgroundColor: "var(--status-err-bg)",
      borderColor: "var(--status-err-border)",
      color: "var(--status-err-text)",
    },
  },
  NO_PERMISSION: {
    label: "Restricted",
    style: {
      backgroundColor: "var(--status-neutral-bg)",
      borderColor: "var(--status-neutral-border)",
      color: "var(--status-neutral-text)",
    },
  },
  INACTIVE: {
    label: "Disabled",
    style: {
      backgroundColor: "var(--status-warn-bg)",
      borderColor: "var(--status-warn-border)",
      color: "var(--status-warn-text)",
    },
  },
};

export default function PortalPage() {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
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

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "/") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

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

  const authorizedModules = useMemo(
    () => filteredModules.filter((m) => m.decision.allowed),
    [filteredModules],
  );
  const restrictedModules = useMemo(
    () => filteredModules.filter((m) => !m.decision.allowed),
    [filteredModules],
  );

  if (loading || !data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <p className="text-sm text-[var(--text-muted)]">
          Verifying directory session...
        </p>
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

  const stats = [
    {
      label: "Authorized Apps",
      value: authorizedCount,
      accent: "from-blue-500 to-cyan-400",
    },
    {
      label: "Restricted Apps",
      value: restrictedCount,
      accent: "from-slate-400 to-slate-500",
    },
    {
      label: "Assigned Roles",
      value: data.user.roles.length,
      accent: "from-indigo-500 to-blue-500",
    },
    {
      label: "Policy Overrides",
      value: overrideCount,
      accent: "from-cyan-500 to-teal-400",
    },
  ];

  function renderAppCard(mod: UserModule, idx: number, restrictedCard: boolean) {
    const { decision } = mod;
    const badge = SOURCE_META[decision.source] ?? SOURCE_META.NO_PERMISSION;
    const isPending = pendingModIds.has(mod.id);

    return (
      <article
        key={mod.id}
        style={{ "--stagger-i": idx } as CSSProperties}
        className={`nal-card nal-card-interactive nal-stagger group flex flex-col justify-between p-5 ${
          restrictedCard ? "bg-[var(--bg-surface-muted)]" : ""
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold transition-transform duration-200 group-hover:scale-105 ${
                  decision.allowed
                    ? "nal-brand-badge text-white"
                    : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                }`}
              >
                {mod.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {mod.name}
                </h3>
                <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                  {mod.slug}
                </p>
              </div>
            </div>
            <span
              style={badge.style}
              className="shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium"
            >
              {badge.label}
              {decision.accessLevel ? ` · ${decision.accessLevel}` : ""}
            </span>
          </div>

          <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {mod.description || "Registered OIDC target application"}
          </p>

          <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-2.5 py-1.5 text-xs text-[var(--text-muted)]">
            {decision.reason}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            OIDC · PKCE
          </span>
          {decision.allowed ? (
            <button
              type="button"
              onClick={() => launchModule(mod)}
              className="nal-btn-primary group/btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
            >
              <span>Launch App</span>
              <ExternalLinkIcon className="h-3.5 w-3.5 transition-transform duration-150 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" />
            </button>
          ) : (
            <div className="flex items-center gap-2">
              {isPending ? (
                <span
                  style={{
                    backgroundColor: "var(--status-warn-bg)",
                    borderColor: "var(--status-warn-border)",
                    color: "var(--status-warn-text)",
                  }}
                  className="rounded-md border px-2.5 py-1 text-[11px] font-medium"
                >
                  Pending Review
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setReqError("");
                    setRequestTarget(mod);
                  }}
                  className="rounded-lg border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--brand-soft-text)] transition-colors hover:brightness-110"
                >
                  Request Access
                </button>
              )}
              <button
                type="button"
                onClick={() => launchModule(mod)}
                className="nal-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                title="Test SSO Policy Enforcement (403)"
                aria-label={`Test policy enforcement for ${mod.name}`}
              >
                <LockIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </article>
    );
  }

  return (
    <AppShell
      user={data.user}
      title="Applications"
      subtitle="Single Sign-On workspace governed by RBAC and user access policies"
      activeNav="apps"
      onLogout={handleLogout}
    >
      {/* Workspace Context Welcome Banner */}
      <section className="nal-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Welcome back, {data.user.name}
            </h2>
            {data.user.npk && (
              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                NPK {data.user.npk}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <span>{data.user.department}</span>
            <span>·</span>
            {data.user.roles.length > 0 ? (
              data.user.roles.map((r) => (
                <span
                  key={r}
                  className="rounded-md border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-2 py-0.5 font-medium text-[var(--brand-soft-text)]"
                >
                  {r}
                </span>
              ))
            ) : (
              <span>No roles assigned</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingModIds.size > 0 && (
            <button
              type="button"
              onClick={() => setFilter("restricted")}
              style={{
                backgroundColor: "var(--status-warn-bg)",
                borderColor: "var(--status-warn-border)",
                color: "var(--status-warn-text)",
              }}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-85"
            >
              {pendingModIds.size} Pending Request
              {pendingModIds.size > 1 ? "s" : ""}
            </button>
          )}
          <span className="text-xs text-[var(--text-muted)]">
            Press <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px]">/</kbd> to search
          </span>
        </div>
      </section>

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s, idx) => (
          <div
            key={s.label}
            style={{ "--stagger-i": idx } as CSSProperties}
            className="nal-card nal-stagger relative overflow-hidden p-4"
          >
            <div
              className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${s.accent}`}
            />
            <div className="text-xs font-medium text-[var(--text-muted)]">
              {s.label}
            </div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {s.value}
            </div>
          </div>
        ))}
      </section>

      {/* Search & Filter Controls */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by app name, slug, or description..."
            className="nal-input w-full py-2 pl-9 pr-8 text-sm"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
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
              className={`rounded-lg px-3 py-1 text-xs font-medium transition-all duration-150 ${
                filter === item.key
                  ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Grouped Application Sections */}
      {filteredModules.length === 0 ? (
        <div className="nal-card flex flex-col items-center justify-center gap-3 border-dashed p-10 text-center">
          <p className="text-sm text-[var(--text-muted)]">
            No applications match your current search or filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setFilter("all");
            }}
            className="nal-btn-secondary px-3.5 py-1.5 text-xs"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {authorizedModules.length > 0 && (
            <section aria-labelledby="authorized-apps-heading" className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <h2
                    id="authorized-apps-heading"
                    className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Ready to Launch ({authorizedModules.length})
                  </h2>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {authorizedModules.map((mod, idx) =>
                  renderAppCard(mod, idx, false),
                )}
              </div>
            </section>
          )}

          {restrictedModules.length > 0 && (
            <section aria-labelledby="restricted-apps-heading" className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  <h2
                    id="restricted-apps-heading"
                    className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Restricted — Access Required ({restrictedModules.length})
                  </h2>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {restrictedModules.map((mod, idx) =>
                  renderAppCard(mod, idx + authorizedModules.length, true),
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {requestTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setRequestTarget(null)}
          />
          <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Request Access — {requestTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitAccessRequest} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Access Level Needed
                </label>
                <select
                  value={reqLevel}
                  onChange={(e) => setReqLevel(e.target.value as AccessLevel)}
                  className="nal-input mt-1 w-full px-3 py-2 text-sm"
                >
                  <option value="read">read</option>
                  <option value="write">write</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Business Justification
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Why do you need access to this application?"
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  className="nal-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              {reqError && (
                <p className="rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs text-[var(--status-err-text)]">
                  {reqError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRequestTarget(null)}
                  className="nal-btn-secondary px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="nal-btn-primary px-4 py-2 text-xs">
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
