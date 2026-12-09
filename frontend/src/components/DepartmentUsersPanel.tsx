"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AccessLevel } from "@/lib/api";
import { usePagination } from "@/lib/pagination";
import { CloseIcon, SearchIcon } from "./icons";
import { PaginationBar } from "./PaginationBar";

export interface DirectoryUser {
  id: string;
  email: string;
  npk?: string | null;
  plant_code?: string | null;
  company?: string | null;
  position?: string | null;
  division?: string | null;
  section?: string | null;
  sub_section?: string | null;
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
  const [search, setSearch] = useState("");
  const [selectedDept, setSelectedDept] = useState<string>("all");
  const [plantFilter, setPlantFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">(
    "all",
  );
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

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

  // Build top department summary cards
  const departmentCards = useMemo(() => {
    const map = new Map<
      string,
      { total: number; active: number; divisions: Set<string> }
    >();
    for (const u of users) {
      const dept = u.department || "General";
      const entry = map.get(dept) ?? {
        total: 0,
        active: 0,
        divisions: new Set<string>(),
      };
      entry.total += 1;
      if (u.is_active) entry.active += 1;
      if (u.division?.trim()) entry.divisions.add(u.division.trim());
      map.set(dept, entry);
    }

    const totalActive = users.filter((u) => u.is_active).length;
    const perDept = Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, info]) => ({
        key: name,
        label: name,
        total: info.total,
        active: info.active,
        divisionLabel:
          info.divisions.size === 1 ? Array.from(info.divisions)[0] : null,
      }));

    return [
      {
        key: "all",
        label: "All Departments",
        total: users.length,
        active: totalActive,
        divisionLabel: `${perDept.length} units`,
      },
      ...perDept,
    ];
  }, [users]);

  const plantOptions = useMemo(() => {
    const set = new Set<string>();
    for (const u of users) {
      if (u.plant_code) set.add(u.plant_code);
    }
    return Array.from(set).sort();
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const dept = u.department || "General";
      if (selectedDept !== "all" && dept !== selectedDept) return false;
      if (plantFilter === "none" && u.plant_code) return false;
      if (
        plantFilter !== "all" &&
        plantFilter !== "none" &&
        u.plant_code !== plantFilter
      ) {
        return false;
      }
      if (roleFilter !== "all" && !u.roles.some((r) => r.id === roleFilter)) {
        return false;
      }
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "suspended" && u.is_active) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.npk ?? "").toLowerCase().includes(q) ||
        (u.position ?? "").toLowerCase().includes(q) ||
        (u.division ?? "").toLowerCase().includes(q) ||
        (u.section ?? "").toLowerCase().includes(q) ||
        dept.toLowerCase().includes(q)
      );
    });
  }, [users, selectedDept, plantFilter, roleFilter, statusFilter, search]);

  const pager = usePagination(filteredUsers);

  const selectedUser = useMemo(
    () =>
      selectedUserId
        ? (users.find((u) => u.id === selectedUserId) ?? null)
        : null,
    [users, selectedUserId],
  );

  useEffect(() => {
    if (!selectedUser) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSelectedUserId(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedUser]);

  const activeCountInScope = filteredUsers.filter((u) => u.is_active).length;

  return (
    <div className="nal-fade-up space-y-4">
      {/* Top Clickable Department Filter Cards */}
      <section
        aria-label="Filter by department"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
      >
        {departmentCards.map((card) => {
          const isActive = selectedDept === card.key;
          const suspended = card.total - card.active;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setSelectedDept(card.key)}
              aria-pressed={isActive}
              className={`nal-card p-3.5 text-left transition-all duration-150 ${
                isActive
                  ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)] ring-1 ring-[var(--brand-primary)]"
                  : "hover:-translate-y-0.5 hover:bg-[var(--bg-surface-hover)]"
              }`}
            >
              <div
                className={`truncate text-xs font-semibold ${
                  isActive ? "" : "text-[var(--text-primary)]"
                }`}
                title={card.label}
              >
                {card.label}
              </div>
              <div
                className={`nal-heading mt-1.5 text-2xl tabular-nums ${
                  isActive ? "" : "text-[var(--text-primary)]"
                }`}
              >
                {card.total}
              </div>
              <div
                className={`mt-1 truncate font-mono text-[11px] ${
                  isActive ? "opacity-80" : "text-[var(--text-muted)]"
                }`}
              >
                {card.active} active
                {suspended > 0 ? ` · ${suspended} off` : ""}
                {card.divisionLabel ? ` · ${card.divisionLabel}` : ""}
              </div>
            </button>
          );
        })}
      </section>

      {/* Toolbar: Search + Plant/Role/Status Filters + Create User */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, NPK, email, unit..."
              className="nal-input w-full py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            aria-label="Filter by plant"
            value={plantFilter}
            onChange={(e) => setPlantFilter(e.target.value)}
            className="nal-input px-3 py-2 text-xs sm:text-sm"
          >
            <option value="all">All Plants</option>
            <option value="none">Auto / Unassigned</option>
            {plantOptions.map((p) => (
              <option key={p} value={p}>
                Plant: {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="nal-input px-3 py-2 text-xs sm:text-sm"
          >
            <option value="all">All Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                Role: {r.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "all" | "active" | "suspended",
              )
            }
            className="nal-input px-3 py-2 text-xs sm:text-sm"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenCreateUser}
          className="nal-btn-primary shrink-0 px-4 py-2 text-sm"
        >
          Create User
        </button>
      </div>

      {/* Full-Width Single Compact Paginated Workers Table */}
      <section className="nal-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {selectedDept === "all" ? "All Workers" : selectedDept}
            </h2>
            <span className="nal-badge border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              {filteredUsers.length}{" "}
              {filteredUsers.length === 1 ? "worker" : "workers"}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="font-medium text-[var(--status-ok-text)]">
              {activeCountInScope} active
            </span>
            {filteredUsers.length - activeCountInScope > 0 && (
              <span className="font-medium text-[var(--status-err-text)]">
                · {filteredUsers.length - activeCountInScope} suspended
              </span>
            )}
            {(selectedDept !== "all" ||
              plantFilter !== "all" ||
              roleFilter !== "all" ||
              statusFilter !== "all" ||
              search.trim() !== "") && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDept("all");
                  setPlantFilter("all");
                  setRoleFilter("all");
                  setStatusFilter("all");
                  setSearch("");
                }}
                className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5">Worker</th>
                <th className="px-4 py-2.5">Unit / Department</th>
                <th className="px-4 py-2.5">Plant</th>
                <th className="px-4 py-2.5">Roles</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {pager.pagedItems.map((u) => {
                const isSelected = selectedUserId === u.id;
                return (
                  <tr
                    key={u.id}
                    className={`transition-colors hover:bg-[var(--bg-surface-hover)] ${
                      isSelected ? "bg-[var(--bg-surface-hover)]" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="nal-brand-badge flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white">
                          {initials(u.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium text-[var(--text-primary)]">
                            <span className="truncate">{u.name}</span>
                            {u.npk && (
                              <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.2 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                                {u.npk}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-xs text-[var(--text-muted)]">
                            {u.email}
                            {u.position ? ` · ${u.position}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        {u.department || "General"}
                      </div>
                      {(u.division || u.section) && (
                        <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                          {[u.division, u.section].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                        {u.plant_code || "Auto"}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.roles.length > 0 ? (
                          u.roles.map((r) => (
                            <span
                              key={r.id}
                              className="nal-badge border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--brand-soft-text)]"
                            >
                              {r.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">
                            No role
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <span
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
                        className="nal-badge inline-block px-2.5 py-0.5 text-[11px] font-semibold"
                      >
                        {u.is_active ? "Active" : "Suspended"}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedUserId(u.id)}
                        className="nal-btn-secondary px-3 py-1 text-xs"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-[var(--text-muted)]"
                  >
                    No workers match the current department or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={pager.page}
          totalPages={pager.totalPages}
          pageSize={pager.pageSize}
          total={pager.total}
          onPageChange={pager.setPage}
          onPageSizeChange={pager.setPageSize}
        />
      </section>

      {/* Slide-Over Worker Detail Drawer (portaled to body for full-viewport overlay) */}
      {selectedUser &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-40 flex justify-end">
            <div
              className="fixed inset-0 bg-[var(--bg-overlay)]"
              onClick={() => setSelectedUserId(null)}
            />
            <aside className="nal-drawer-right relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-overlay)]">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="nal-brand-badge flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white">
                    {initials(selectedUser.name)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {selectedUser.name}
                      </h2>
                      {selectedUser.npk && (
                        <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.2 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                          {selectedUser.npk}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      {selectedUser.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUserId(null)}
                  className="rounded-[var(--radius-input)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                  aria-label="Close worker drawer"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Organization Profile
                  </div>
                  <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                    <div>
                      <dt className="text-[11px] text-[var(--text-muted)]">
                        Division
                      </dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {selectedUser.division || "-"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--text-muted)]">
                        Department
                      </dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {selectedUser.department}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--text-muted)]">
                        Section
                      </dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {selectedUser.section || "-"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--text-muted)]">
                        Position
                      </dt>
                      <dd className="font-medium text-[var(--text-primary)]">
                        {selectedUser.position || "-"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <label
                    htmlFor="drawer-plant-select"
                    className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Assigned Plant
                  </label>
                  <select
                    id="drawer-plant-select"
                    value={selectedUser.plant_code ?? ""}
                    onChange={(e) =>
                      onChangePlant(selectedUser, e.target.value || null)
                    }
                    className="nal-input mt-1.5 w-full px-3 py-2 text-sm"
                  >
                    {PLANT_OPTIONS.map((p) => (
                      <option key={p || "auto"} value={p}>
                        {p || "Auto (default by role)"}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Assigned Roles (Click to toggle)
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {roles.map((r) => {
                      const active = selectedUser.roles.some(
                        (ur) => ur.id === r.id,
                      );
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onToggleRole(selectedUser, r.id)}
                          className={`rounded-[var(--radius-input)] border px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] font-semibold text-[var(--brand-soft-text)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {r.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Effective SSO Access
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {(() => {
                      const apps = computeEffectiveApps(
                        selectedUser,
                        roleMap,
                        modules,
                        rulesByUser.get(selectedUser.id) ?? [],
                      );
                      if (apps.length === 0) {
                        return (
                          <p className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
                            {selectedUser.is_active
                              ? "No effective module access granted."
                              : "Account is suspended — all SSO access blocked."}
                          </p>
                        );
                      }
                      return apps.map((app) => (
                        <div
                          key={app.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-[var(--text-primary)]">
                            {app.name}
                          </span>
                          <span
                            style={
                              app.source === "CUSTOM_ALLOW"
                                ? {
                                    backgroundColor: "var(--brand-soft)",
                                    borderColor: "var(--brand-soft-border)",
                                    color: "var(--brand-soft-text)",
                                  }
                                : {
                                    backgroundColor: "var(--status-ok-bg)",
                                    borderColor: "var(--status-ok-border)",
                                    color: "var(--status-ok-text)",
                                  }
                            }
                            className="nal-badge px-2 py-0.5 font-mono text-[10px] font-semibold"
                          >
                            {app.level} ·{" "}
                            {app.source === "CUSTOM_ALLOW" ? "Rule" : "RBAC"}
                          </span>
                        </div>
                      ));
                    })()}
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Security Actions
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onToggleStatus(selectedUser)}
                      className={
                        selectedUser.is_active
                          ? "nal-btn-danger px-3.5 py-2 text-xs"
                          : "nal-btn-primary px-3.5 py-2 text-xs"
                      }
                    >
                      {selectedUser.is_active
                        ? "Suspend Account"
                        : "Activate Account"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetPassword(selectedUser)}
                      className="nal-btn-secondary px-3.5 py-2 text-xs"
                    >
                      Reset Password
                    </button>
                  </div>
                </div>
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </div>
  );
}
