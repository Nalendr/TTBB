"use client";

import { useMemo, useState } from "react";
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

  const departments = useMemo(
    () => Array.from(new Set(users.map((u) => u.department))).sort(),
    [users],
  );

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user or department..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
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
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {allExpanded ? "Collapse All" : "Expand All"}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCreateUser}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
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
            <div
              key={dept}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleDepartment(dept)}
                className="flex w-full items-center justify-between gap-4 bg-white px-4 py-3.5 text-left transition-colors hover:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600">
                    {isOpen ? (
                      <ChevronDownIcon className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRightIcon className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="text-sm font-semibold text-slate-900">
                    {dept}
                  </span>
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {members.length}{" "}
                    {members.length === 1 ? "member" : "members"}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-emerald-700">
                    {activeCount} active
                  </span>
                  {suspendedCount > 0 && (
                    <span className="font-medium text-red-700">
                      · {suspendedCount} suspended
                    </span>
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="overflow-x-auto border-t border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Identity</th>
                        <th className="px-4 py-2.5">Assigned Roles</th>
                        <th className="px-4 py-2.5">Plant</th>
                        <th className="px-4 py-2.5">Effective Apps</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Security</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {members.map((u) => {
                        const effectiveApps = computeEffectiveApps(
                          u,
                          roleMap,
                          modules,
                          rulesByUser.get(u.id) ?? [],
                        );
                        return (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex items-center gap-3">
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                                {initials(u.name)}
                              </span>
                              <div>
                                <div className="flex items-center gap-1.5 font-medium text-slate-900">
                                  <span>{u.name}</span>
                                  {u.npk && (
                                    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.2 font-mono text-[10px] font-medium text-slate-600">
                                      {u.npk}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500">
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
                                        ? "border-blue-600 bg-blue-50 text-blue-700"
                                        : "border-slate-200 bg-white text-slate-500 hover:border-slate-300"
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
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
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
                                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                                      app.source === "CUSTOM_ALLOW"
                                        ? "border-blue-200 bg-blue-50 text-blue-700"
                                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                                    }`}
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
                                <span className="text-xs text-slate-400">
                                  {u.is_active ? "None" : "Suspended"}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => onToggleStatus(u)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                                u.is_active
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-red-200 bg-red-50 text-red-700"
                              }`}
                            >
                              {u.is_active ? "Active" : "Suspended"}
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => onResetPassword(u)}
                              className="whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No users match the current filter.
          </div>
        )}
      </div>
    </div>
  );
}
