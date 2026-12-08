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
    },
    {
      label: "Restricted Apps",
      value: restrictedCount,
    },
    {
      label: "Assigned Roles",
      value: data.user.roles.length,
    },
    {
      label: "Policy Overrides",
      value: overrideCount,
    },
  ];

  function renderAppCard(mod: UserModule, idx: number, restrictedCard: boolean) {
    const { decision } = mod;
    const badge = SOURCE_META[decision.source] ?? SOURCE_META.NO_PERMISSION;
    const isPending = pendingModIds.has(mod.id);
    const isCustomAllow = decision.source === "CUSTOM_ALLOW";

    return (
      <article
        key={mod.id}
        style={{ "--stagger-i": idx } as CSSProperties}
        className={`nal-card nal-card-interactive nal-stagger group flex flex-col justify-between overflow-hidden ${
          restrictedCard ? "bg-[var(--bg-surface-muted)]" : "bg-[var(--bg-surface)]"
        }`}
      >
        <div>
          <div className="nal-app-card-head">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`nal-app-icon flex h-9 w-9 shrink-0 items-center justify-center font-mono text-xs font-bold ${
                  !decision.allowed ? "opacity-75" : ""
                }`}
              >
                {mod.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="truncate font-mono text-xs font-medium opacity-80">
                {mod.slug}
              </span>
            </div>

            <span
              style={badge.style}
              className="nal-badge shrink-0 px-2.5 py-0.5 text-[11px] font-semibold"
            >
              {badge.label}
              {decision.accessLevel ? ` · ${decision.accessLevel}` : ""}
            </span>
          </div>

          <div className="px-5 pb-4 pt-2">
            <h3 className="nal-heading truncate text-base text-[var(--text-primary)]">
              {mod.name}
            </h3>

            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {mod.description || "Registered OIDC target application"}
            </p>

            <div className="mt-3.5 flex flex-wrap gap-1.5">
              <span className="nal-badge border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                OIDC · PKCE
              </span>
              <span className="nal-badge border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {decision.reason}
              </span>
            </div>
          </div>
        </div>

        <div className="mx-5 mb-5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3.5">
          <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
            {decision.allowed ? "SSO Ready" : "Policy Locked"}
          </span>
          {decision.allowed ? (
            <button
              type="button"
              onClick={() => launchModule(mod)}
              className="nal-btn-primary group/btn inline-flex items-center gap-1.5 px-4 py-1.5 text-xs"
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
                  className="nal-badge px-2.5 py-1 text-[11px] font-semibold"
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
                  className="nal-btn-acid px-3 py-1.5 text-xs"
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
      {/* Notion / WorkOS Default Welcome + Compact 4-Column KPI Row */}
      <div className="not-pzn space-y-5">
        <section className="nal-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                style={{
                  backgroundColor: "var(--status-ok-bg)",
                  borderColor: "var(--status-ok-border)",
                  color: "var(--status-ok-text)",
                }}
                className="nal-badge inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <span className="nal-pulse-dot h-1.5 w-1.5 rounded-full bg-current" />
                Active SSO Session
              </span>
              {data.user.npk && (
                <span className="nal-badge border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                  NPK {data.user.npk}
                </span>
              )}
            </div>

            <h2 className="nal-heading mt-2.5 text-xl text-[var(--text-primary)] sm:text-2xl">
              Welcome back, {data.user.name}
            </h2>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <span>{data.user.department}</span>
              <span>·</span>
              {data.user.roles.length > 0 ? (
                data.user.roles.map((r) => (
                  <span
                    key={r}
                    className="nal-badge border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand-soft-text)]"
                  >
                    {r}
                  </span>
                ))
              ) : (
                <span>No roles assigned</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {pendingModIds.size > 0 && (
              <button
                type="button"
                onClick={() => setFilter("restricted")}
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  borderColor: "var(--status-warn-border)",
                  color: "var(--status-warn-text)",
                }}
                className="nal-badge px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-85"
              >
                {pendingModIds.size} Pending Request
                {pendingModIds.size > 1 ? "s" : ""}
              </button>
            )}
            <span className="text-xs text-[var(--text-muted)]">
              Press{" "}
              <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                /
              </kbd>{" "}
              to search
            </span>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {stats.map((s, idx) => (
            <div
              key={s.label}
              style={{ "--stagger-i": idx } as CSSProperties}
              className="nal-card nal-stagger p-4"
            >
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {s.label}
              </div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {s.value}
              </div>
            </div>
          ))}
        </section>
      </div>

      {/* PZN Neo-Brutalist Hero Welcome + Stacked Stats */}
      <section className="only-pzn grid border-[3px] border-[var(--border-ink)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-5 p-6 lg:col-span-8 lg:p-7">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 border-2 border-[var(--border-ink)] bg-[var(--brand-acid)] px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0e0e0e]">
                <span className="h-2 w-2 rounded-full bg-[#0e0e0e]" />
                Active SSO Session
              </span>
              {data.user.npk && (
                <span className="border-2 border-[var(--border-ink)] bg-[var(--bg-surface-muted)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--text-primary)]">
                  NPK {data.user.npk}
                </span>
              )}
            </div>

            <h2 className="pzn-display mt-4 text-3xl sm:text-4xl text-[var(--text-primary)]">
              Welcome back,{" "}
              <span className="text-[var(--brand-primary)]">
                {data.user.name}
              </span>
            </h2>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold uppercase text-[var(--text-muted)]">
                {data.user.department}
              </span>
              <span className="font-mono text-[var(--border-ink)]">/</span>
              {data.user.roles.length > 0 ? (
                data.user.roles.map((r) => (
                  <span
                    key={r}
                    className="border-2 border-[var(--border-ink)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)]"
                  >
                    {r}
                  </span>
                ))
              ) : (
                <span className="font-mono text-[var(--text-muted)]">
                  No roles assigned
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[var(--border-ink)] pt-4">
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
                  className="border-2 px-3 py-1.5 font-mono text-xs font-bold uppercase shadow-[var(--shadow-hard-sm)] transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5"
                >
                  {pendingModIds.size} Pending Request
                  {pendingModIds.size > 1 ? "s" : ""}
                </button>
              )}
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              Press{" "}
              <kbd className="border-2 border-[var(--border-ink)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--text-primary)]">
                /
              </kbd>{" "}
              to search
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-[2px] border-t-[3px] border-[var(--border-ink)] bg-[var(--border-ink)] sm:grid-cols-4 lg:col-span-4 lg:grid-cols-1 lg:border-t-0 lg:border-l-[3px]">
          {stats.map((s) => (
            <div
              key={s.label}
              className="flex flex-col justify-between gap-1 bg-[var(--bg-canvas)] px-4 py-3.5 lg:flex-row lg:items-center lg:gap-4 lg:px-5"
            >
              <div className="pzn-display text-2xl tabular-nums text-[var(--text-primary)] sm:text-3xl">
                {s.value}
              </div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] lg:text-right lg:text-[11px]">
                {s.label}
              </div>
            </div>
          ))}
        </div>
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
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="nal-segment flex w-full sm:inline-flex sm:w-auto">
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
              className={`nal-segment-btn flex-1 whitespace-nowrap px-2.5 py-1.5 text-center text-xs sm:flex-initial sm:px-3 sm:py-1 ${
                filter === item.key
                  ? "bg-[var(--brand-primary)] text-[var(--brand-primary-ink)]"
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
          <p className="text-sm font-medium text-[var(--text-muted)]">
            No applications match your current search or filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setFilter("all");
            }}
            className="nal-btn-secondary px-4 py-2 text-xs"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {authorizedModules.length > 0 && (
            <section aria-labelledby="authorized-apps-heading" className="space-y-3.5">
              <div className="flex flex-col justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 sm:flex-row sm:items-end">
                <div>
                  <div className="nal-eyebrow">01 / Authorized Catalog</div>
                  <h2
                    id="authorized-apps-heading"
                    className="nal-heading mt-0.5 text-lg sm:text-xl text-[var(--text-primary)]"
                  >
                    Ready to Launch ({authorizedModules.length})
                  </h2>
                </div>
                <p className="font-mono text-xs text-[var(--text-muted)]">
                  Single Sign-On enabled via OIDC PKCE
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {authorizedModules.map((mod, idx) =>
                  renderAppCard(mod, idx, false),
                )}
              </div>
            </section>
          )}

          {restrictedModules.length > 0 && (
            <section aria-labelledby="restricted-apps-heading" className="space-y-3.5">
              <div className="flex flex-col justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 sm:flex-row sm:items-end">
                <div>
                  <div className="nal-eyebrow">02 / Restricted Modules</div>
                  <h2
                    id="restricted-apps-heading"
                    className="nal-heading mt-0.5 text-lg sm:text-xl text-[var(--text-primary)]"
                  >
                    Access Required ({restrictedModules.length})
                  </h2>
                </div>
                <p className="font-mono text-xs text-[var(--text-muted)]">
                  Submit a justification to request role or custom access
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
            className="fixed inset-0 bg-[var(--bg-overlay)]"
            onClick={() => setRequestTarget(null)}
          />
          <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h2 className="nal-heading text-base text-[var(--text-primary)]">
                Request Access — {requestTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="rounded-[var(--radius-input)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitAccessRequest} className="mt-4 space-y-3">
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
                <p className="rounded-[var(--radius-input)] border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs font-medium text-[var(--status-err-text)]">
                  {reqError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRequestTarget(null)}
                  className="nal-btn-secondary px-3.5 py-2 text-xs"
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
