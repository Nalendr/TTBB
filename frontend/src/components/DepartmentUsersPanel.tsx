"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon, ChevronRightIcon, SearchIcon } from "./icons";

export interface DirectoryUser {
  id: string;
  email: string;
  name: string;
  department: string;
  is_active: boolean;
  roles: Array<{ id: string; name: string }>;
}

export interface DirectoryRole {
  id: string;
  name: string;
}

interface DepartmentUsersPanelProps {
  users: DirectoryUser[];
  roles: DirectoryRole[];
  onToggleRole: (user: DirectoryUser, roleId: string) => void;
  onToggleStatus: (user: DirectoryUser) => void;
  onResetPassword: (user: DirectoryUser) => void;
  onOpenCreateUser: () => void;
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
  onToggleRole,
  onToggleStatus,
  onResetPassword,
  onOpenCreateUser,
}: DepartmentUsersPanelProps) {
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
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Security</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {members.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                                {initials(u.name)}
                              </span>
                              <div>
                                <div className="font-medium text-slate-900">
                                  {u.name}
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
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => onResetPassword(u)}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Reset Password
                            </button>
                          </td>
                        </tr>
                      ))}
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
