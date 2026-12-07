"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AccessLevel } from "@/lib/api";
import { ChevronDownIcon, ChevronRightIcon, SearchIcon } from "./icons";

export interface DirectoryUser {
  id: string;
  email: string;
  npk?: string | null;
  plant_code?: string | null;
  name: string;
  department: string;
  is_active: boolean;
  roles: Array<{ id: string; name: string }>;
}

export interface DirectoryRole {
  id: string;
  name: string;
  permissions: Array<{
    module_id: string;
    slug: string;
    access_level: AccessLevel;
  }>;
}

export interface DirectoryModule {
  id: string;
  slug: string;
  name: string;
  is_active: boolean;
}

export interface DirectoryRule {
  user_id: string;
  module_id: string;
  effect: "ALLOW" | "DENY";
  access_level: AccessLevel;
  expires_at: string | null;
}

interface DepartmentUsersPanelProps {
  users: DirectoryUser[];
  roles: DirectoryRole[];
  modules: DirectoryModule[];
  rules: DirectoryRule[];
  onToggleRole: (user: DirectoryUser, roleId: string) => void;
  onChangePlant: (user: DirectoryUser, plantCode: string | null) => void;
  onToggleStatus: (user: DirectoryUser) => void;
  onResetPassword: (user: DirectoryUser) => void;
  onOpenCreateUser: () => void;
}

const PLANT_OPTIONS = ["", "UNIT", "BODY", "ELECTRIC"] as const;

const LEVEL_RANK: Record<AccessLevel, number> = {
  read: 1,
  write: 2,
  admin: 3,
};

function computeEffectiveApps(
  user: DirectoryUser,
  roleMap: Map<string, DirectoryRole>,
  modules: DirectoryModule[],
  userRules: DirectoryRule[],
): Array<{
  id: string;
  name: string;
  level: AccessLevel;
  source: "RBAC" | "CUSTOM_ALLOW";
}> {
  if (!user.is_active) return [];
  const now = Date.now();
  const ruleByMod = new Map<string, DirectoryRule>();
  for (const r of userRules) {
    if (!r.expires_at || new Date(r.expires_at).getTime() > now) {
      ruleByMod.set(r.module_id, r);
    }
  }

  const out: Array<{
    id: string;
    name: string;
    level: AccessLevel;
    source: "RBAC" | "CUSTOM_ALLOW";
  }> = [];

  for (const mod of modules) {
    if (!mod.is_active) continue;
    const rule = ruleByMod.get(mod.id);
    if (rule) {
      if (rule.effect === "ALLOW") {
        out.push({
          id: mod.id,
          name: mod.name,
          level: rule.access_level,
          source: "CUSTOM_ALLOW",
        });
      }
      continue;
    }

    let best: AccessLevel | null = null;
    for (const ur of user.roles) {
      const fullRole = roleMap.get(ur.id);
      const perm = fullRole?.permissions.find((p) => p.module_id === mod.id);
      if (perm && (!best || LEVEL_RANK[perm.access_level] > LEVEL_RANK[best])) {
        best = perm.access_level;
      }
    }
    if (best) {
      out.push({ id: mod.id, name: mod.name, level: best, source: "RBAC" });
    }
  }

  return out;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function DepartmentUsersPanel({
  users,
  roles,
  modules,
  rules,
  onToggleRole,
  onChangePlant,
  onToggleStatus,
  onResetPassword,
  onOpenCreateUser,
}: DepartmentUsersPanelProps) {
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const rulesByUser = useMemo(() => {
    const map = new Map<string, DirectoryRule[]>();
    for (const r of rules) {
      const list = map.get(r.user_id) ?? [];
      list.push(r);
      map.set(r.user_id, list);
    }
    return map;
  }, [rules]);
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const autoExpandedRef = useRef(false);

  const departments = useMemo(
    () => Array.from(new Set(users.map((u) => u.department))).sort(),
    [users],
  );

  useEffect(() => {
    if (!autoExpandedRef.current && departments.length > 0) {
      autoExpandedRef.current = true;
      setExpanded(new Set([departments[0]]));
    }
  }, [departments]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, DirectoryUser[]>();

    for (const user of users) {
      if (departmentFilter !== "all" && user.department !== departmentFilter) {
        continue;
      }
      if (
        q &&
        !user.name.toLowerCase().includes(q) &&
        !user.email.toLowerCase().includes(q) &&
        !(user.npk ?? "").toLowerCase().includes(q) &&
        !user.department.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = map.get(user.department) ?? [];
      list.push(user);
      map.set(user.department, list);
    }

    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [users, search, departmentFilter]);

  const forceExpandAll = Boolean(search.trim()) || departmentFilter !== "all";
  const allExpanded =
    grouped.length > 0 && grouped.every(([dept]) => expanded.has(dept));

  function toggleDepartment(dept: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(dept)) {
        next.delete(dept);
      } else {
        next.add(dept);
      }
      return next;
    });
  }

  function toggleAll() {
    if (allExpanded) {
      setExpanded(new Set());
    } else {
      setExpanded(new Set(grouped.map(([dept]) => dept)));
    }
  }

  return (
    <div className="nal-fade-up space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user or department..."
              className="nal-input w-full py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="nal-input px-3 py-2 text-sm"
          >
            <option value="all">All Departments ({users.length})</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d} ({users.filter((u) => u.department === d).length})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {!forceExpandAll && grouped.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="nal-btn-secondary px-3 py-2 text-xs"
            >
              {allExpanded ? "Collapse All" : "Expand All"}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCreateUser}
            className="nal-btn-primary px-4 py-2 text-sm"
          >
            Create User
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {grouped.map(([dept, members]) => {
          const isOpen = forceExpandAll || expanded.has(dept);
          const activeCount = members.filter((m) => m.is_active).length;
          const suspendedCount = members.length - activeCount;

          return (
            <div key={dept} className="nal-card overflow-hidden">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleDepartment(dept)}
                className="flex w-full items-center justify-between gap-4 bg-[var(--bg-surface)] px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-transform duration-150">
                    {isOpen ? (
                      <ChevronDownIcon className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRightIcon className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {dept}
                  </span>
                  <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                    {members.length}{" "}
                    {members.length === 1 ? "member" : "members"}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-[var(--status-ok-text)]">
                    {activeCount} active
                  </span>
                  {suspendedCount > 0 && (
                    <span className="font-medium text-[var(--status-err-text)]">
                      · {suspendedCount} suspended
                    </span>
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="nal-fade-up overflow-x-auto border-t border-[var(--border-subtle)]">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                      <tr>
                        <th className="px-4 py-2.5">Identity</th>
                        <th className="px-4 py-2.5">Assigned Roles</th>
                        <th className="px-4 py-2.5">Plant</th>
                        <th className="px-4 py-2.5">Effective Apps</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Security</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {members.map((u) => {
                        const effectiveApps = computeEffectiveApps(
                          u,
                          roleMap,
                          modules,
                          rulesByUser.get(u.id) ?? [],
                        );
                        return (
                          <tr
                            key={u.id}
                            className="transition-colors hover:bg-[var(--bg-surface-hover)]"
                          >
                            <td className="whitespace-nowrap px-4 py-3">
                              <div className="flex items-center gap-3">
                                <span className="nal-brand-badge flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white">
                                  {initials(u.name)}
                                </span>
                                <div>
                                  <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                                    <span>{u.name}</span>
                                    {u.npk && (
                                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.2 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                                        {u.npk}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-[var(--text-muted)]">
                                    {u.email}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {roles.map((r) => {
                                  const active = u.roles.some(
                                    (ur) => ur.id === r.id,
                                  );
                                  return (
                                    <button
                                      key={r.id}
                                      type="button"
                                      onClick={() => onToggleRole(u, r.id)}
                                      className={`rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${
                                        active
                                          ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                                      }`}
                                    >
                                      {r.name}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                aria-label={`Plant for ${u.email}`}
                                value={u.plant_code ?? ""}
                                onChange={(e) =>
                                  onChangePlant(u, e.target.value || null)
                                }
                                className="nal-input px-2 py-1 text-xs font-medium"
                              >
                                {PLANT_OPTIONS.map((p) => (
                                  <option key={p || "auto"} value={p}>
                                    {p || "Auto"}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {effectiveApps.length > 0 ? (
                                  effectiveApps.map((app) => (
                                    <span
                                      key={app.id}
                                      style={
                                        app.source === "CUSTOM_ALLOW"
                                          ? {
                                              backgroundColor: "var(--brand-soft)",
                                              borderColor:
                                                "var(--brand-soft-border)",
                                              color: "var(--brand-soft-text)",
                                            }
                                          : {
                                              backgroundColor:
                                                "var(--status-ok-bg)",
                                              borderColor:
                                                "var(--status-ok-border)",
                                              color: "var(--status-ok-text)",
                                            }
                                      }
                                      className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
                                      title={
                                        app.source === "CUSTOM_ALLOW"
                                          ? "Granted via Custom Rule"
                                          : "Granted via Role (RBAC)"
                                      }
                                    >
                                      {app.name} · {app.level}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-xs text-[var(--text-muted)]">
                                    {u.is_active ? "None" : "Suspended"}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => onToggleStatus(u)}
                                style={
                                  u.is_active
                                    ? {
                                        backgroundColor: "var(--status-ok-bg)",
                                        borderColor: "var(--status-ok-border)",
                                        color: "var(--status-ok-text)",
                                      }
                                    : {
                                        backgroundColor: "var(--status-err-bg)",
                                        borderColor: "var(--status-err-border)",
                                        color: "var(--status-err-text)",
                                      }
                                }
                                className="rounded-md border px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-85"
                              >
                                {u.is_active ? "Active" : "Suspended"}
                              </button>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => onResetPassword(u)}
                                className="nal-btn-secondary whitespace-nowrap px-2.5 py-1 text-xs"
                              >
                                Reset Password
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}

        {grouped.length === 0 && (
          <div className="nal-card border-dashed p-8 text-center text-sm text-[var(--text-muted)]">
            No users match the current filter.
          </div>
        )}
      </div>
    </div>
  );
}
