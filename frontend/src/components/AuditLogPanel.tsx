"use client";

import { useMemo, useState } from "react";
import { AccessLevel } from "@/lib/api";
import { usePagination } from "@/lib/pagination";
import { CloseIcon, SearchIcon } from "./icons";
import { PaginationBar } from "./PaginationBar";

export interface AuditEntry {
  id: string;
  event: string;
  module_slug: string | null;
  user_email: string | null;
  detail: Record<string, unknown>;
  created_at: string;
}

interface LookupUser {
  id: string;
  email: string;
  name: string;
}

interface LookupRole {
  id: string;
  name: string;
}

interface LookupModule {
  id: string;
  slug: string;
  name: string;
}

type EventCategory = "all" | "auth" | "sso" | "directory" | "rules";

function formatAuditDetail(
  entry: AuditEntry,
  userMap: Map<string, LookupUser>,
  roleMap: Map<string, LookupRole>,
  moduleMap: Map<string, LookupModule>,
): string {
  const d = entry.detail ?? {};
  const resolveUser = (id: unknown, fallbackEmail?: unknown): string => {
    if (typeof fallbackEmail === "string" && fallbackEmail) return fallbackEmail;
    if (typeof id === "string") {
      const u = userMap.get(id);
      if (u) return `${u.name} (${u.email})`;
      return id.slice(0, 8);
    }
    return "unknown user";
  };

  const resolveMod = (id: unknown, fallbackSlug?: unknown): string => {
    if (typeof fallbackSlug === "string" && fallbackSlug) return fallbackSlug;
    if (entry.module_slug) return entry.module_slug;
    if (typeof id === "string") {
      return moduleMap.get(id)?.slug ?? id.slice(0, 8);
    }
    return "unknown app";
  };

  switch (entry.event) {
    case "LOGIN_SUCCESS":
      return `Signed in as ${String(d.email ?? entry.user_email ?? "user")}`;
    case "LOGIN_FAILED":
      return `Failed password sign-in for ${String(d.email ?? "unknown")}`;
    case "LOGIN_BLOCKED_INACTIVE":
      return `Blocked sign-in for suspended account ${String(d.email ?? "")}`;
    case "LOGOUT":
      return "Signed out of IAM session";
    case "SSO_GRANTED":
      return `Authorized via ${String(d.source ?? "policy")} (${String(d.accessLevel ?? "read")} access)`;
    case "SSO_DENIED":
      return `Blocked (${String(d.source ?? "DENY")}): ${String(d.reason ?? "Access denied")}`;
    case "USER_CREATED":
      return `Created account for ${String(d.email ?? "new user")}`;
    case "USER_STATUS_UPDATED": {
      const target = resolveUser(d.targetUserId, d.targetEmail);
      return `${d.isActive ? "Activated" : "Suspended"} account ${target}`;
    }
    case "USER_ROLES_UPDATED": {
      const target = resolveUser(d.targetUserId, d.targetEmail);
      const roleNames = Array.isArray(d.roleNames)
        ? (d.roleNames as string[])
        : Array.isArray(d.roleIds)
          ? (d.roleIds as string[]).map((id) => roleMap.get(id)?.name ?? id.slice(0, 8))
          : [];
      return `Assigned roles for ${target} → ${roleNames.length > 0 ? roleNames.join(", ") : "none"}`;
    }
    case "ROLE_CREATED":
      return `Created role "${String(d.name ?? "")}"`;
    case "ROLE_PERMISSIONS_UPDATED": {
      const roleName =
        typeof d.roleName === "string" && d.roleName
          ? d.roleName
          : typeof d.roleId === "string"
            ? (roleMap.get(d.roleId)?.name ?? d.roleId.slice(0, 8))
            : "role";
      const perms = Array.isArray(d.permissions)
        ? (d.permissions as Array<{
            moduleId?: string;
            moduleSlug?: string;
            accessLevel?: AccessLevel;
          }>)
        : [];
      const summary = perms
        .map(
          (p) =>
            `${p.moduleSlug ?? (p.moduleId ? moduleMap.get(p.moduleId)?.slug : undefined) ?? "app"} (${p.accessLevel ?? "read"})`,
        )
        .join(", ");
      return `Updated RBAC for "${roleName}": ${summary || "no modules"}`;
    }
    case "MODULE_CREATED":
      return `Registered OIDC application ${entry.module_slug ?? ""}`;
    case "MODULE_UPDATED":
      return typeof d.isActive === "boolean"
        ? `Set application ${d.isActive ? "Active" : "Disabled"}`
        : "Updated application settings";
    case "RULE_UPSERTED": {
      const target = resolveUser(d.userId, d.targetEmail);
      const mod = resolveMod(d.moduleId);
      const reason =
        typeof d.reason === "string" && d.reason ? ` — "${d.reason}"` : "";
      return `Set ${String(d.effect ?? "RULE")} (${String(d.accessLevel ?? "read")}) for ${target} on ${mod}${reason}`;
    }
    case "RULE_DELETED": {
      const target = resolveUser(d.user_id, d.targetEmail);
      const mod = resolveMod(d.module_id);
      return `Revoked custom rule for ${target} on ${mod}`;
    }
    case "LOGIN_RATE_LIMITED":
      return `Rate-limited login attempts for ${String(d.email ?? "unknown")} (${String(d.ip ?? "")})`;
    case "SESSION_REVOKED": {
      const target = resolveUser(d.targetUserId);
      return `Revoked session (${String(d.handle ?? "")}) for ${target}`;
    }
    case "PASSWORD_CHANGED":
      return "Changed account password";
    case "PASSWORD_RESET_BY_ADMIN":
      return `Reset password for ${resolveUser(d.targetUserId, d.targetEmail)}`;
    case "ACCESS_REQUEST_CREATED":
      return `Requested ${String(d.requestedLevel ?? "read")} access to ${entry.module_slug ?? "app"}`;
    case "ACCESS_REQUEST_APPROVED":
      return `Approved ${String(d.accessLevel ?? "read")} access for ${resolveUser(d.targetUserId, d.targetEmail)} on ${entry.module_slug ?? "app"}`;
    case "ACCESS_REQUEST_REJECTED":
      return `Rejected access request for ${resolveUser(d.targetUserId, d.targetEmail)} on ${entry.module_slug ?? "app"}`;
    default: {
      const keys = Object.keys(d);
      return keys.length > 0 ? JSON.stringify(d) : "-";
    }
  }
}

function matchesCategory(event: string, cat: EventCategory): boolean {
  if (cat === "all") return true;
  if (cat === "auth")
    return (
      event.startsWith("LOGIN") ||
      event === "LOGOUT" ||
      event.startsWith("SESSION_") ||
      event.startsWith("PASSWORD_")
    );
  if (cat === "sso") return event.startsWith("SSO_");
  if (cat === "rules")
    return event.startsWith("RULE_") || event.startsWith("ACCESS_REQUEST_");
  return (
    event.startsWith("USER_") ||
    event.startsWith("ROLE_") ||
    event.startsWith("MODULE_")
  );
}

export function AuditLogPanel({
  logs,
  users,
  roles,
  modules,
}: {
  logs: AuditEntry[];
  users: LookupUser[];
  roles: LookupRole[];
  modules: LookupModule[];
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<EventCategory>("all");
  const [expandedJson, setExpandedJson] = useState<Set<string>>(() => new Set());

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const moduleMap = useMemo(
    () => new Map(modules.map((m) => [m.id, m])),
    [modules],
  );

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs
      .map((l) => ({
        entry: l,
        summary: formatAuditDetail(l, userMap, roleMap, moduleMap),
      }))
      .filter(({ entry, summary }) => {
        if (!matchesCategory(entry.event, category)) return false;
        if (!q) return true;
        return (
          entry.event.toLowerCase().includes(q) ||
          (entry.user_email ?? "").toLowerCase().includes(q) ||
          (entry.module_slug ?? "").toLowerCase().includes(q) ||
          summary.toLowerCase().includes(q)
        );
      });
  }, [logs, userMap, roleMap, moduleMap, search, category]);

  function toggleJson(id: string) {
    setExpandedJson((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const {
    pagedItems,
    page,
    setPage,
    pageSize,
    setPageSize,
    total,
    totalPages,
  } = usePagination(enriched);

  return (
    <div className="nal-fade-up space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter event, actor, or detail..."
            className="nal-input w-full py-2 pl-9 pr-8 text-sm"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear audit search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="nal-segment inline-flex flex-wrap">
          {(
            [
              { key: "all", label: "All" },
              { key: "directory", label: "Directory & Roles" },
              { key: "rules", label: "Rules" },
              { key: "sso", label: "SSO" },
              { key: "auth", label: "Auth" },
            ] as Array<{ key: EventCategory; label: string }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setCategory(item.key)}
              className={`nal-segment-btn px-3 py-1 text-xs ${
                category === item.key
                  ? "bg-[var(--brand-primary)] text-[var(--brand-primary-ink)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="nal-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Detail</th>
                <th className="px-4 py-3 text-right">Raw</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {pagedItems.map(({ entry: l, summary }) => {
                const denied =
                  l.event.includes("DENIED") ||
                  l.event.includes("FAILED") ||
                  l.event.includes("BLOCKED");
                const showRaw = expandedJson.has(l.id);

                return (
                  <tr
                    key={l.id}
                    className="align-top transition-colors hover:bg-[var(--bg-surface-hover)]"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-muted)]">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        style={
                          denied
                            ? {
                                backgroundColor: "var(--status-err-bg)",
                                borderColor: "var(--status-err-border)",
                                color: "var(--status-err-text)",
                              }
                            : {
                                backgroundColor: "var(--status-neutral-bg)",
                                borderColor: "var(--status-neutral-border)",
                                color: "var(--status-neutral-text)",
                              }
                        }
                        className="inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold"
                      >
                        {l.event}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {l.user_email ?? "-"}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-primary)]">
                      <div>{summary}</div>
                      {showRaw && (
                        <pre className="nal-fade-up nal-code-block mt-2 overflow-x-auto p-2.5 font-mono text-[11px]">
                          {JSON.stringify(
                            { module_slug: l.module_slug, ...l.detail },
                            null,
                            2,
                          )}
                        </pre>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleJson(l.id)}
                        className="nal-btn-secondary px-2 py-0.5 font-mono text-[11px]"
                      >
                        {showRaw ? "Hide" : "JSON"}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {enriched.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-sm text-[var(--text-muted)]"
                  >
                    No audit events match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          totalPages={totalPages}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>
    </div>
  );
}
