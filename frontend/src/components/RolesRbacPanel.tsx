"use client";

import { FormEvent, useEffect, useState } from "react";
import { AccessLevel } from "@/lib/api";

export interface RbacRole {
  id: string;
  name: string;
  description: string;
  permissions: Array<{
    module_id: string;
    slug: string;
    access_level: AccessLevel;
  }>;
}

export interface RbacModule {
  id: string;
  slug: string;
  name: string;
  description: string;
}

interface RolesRbacPanelProps {
  roles: RbacRole[];
  modules: RbacModule[];
  onCreateRole: (name: string, description: string) => Promise<void>;
  onSetPermission: (
    role: RbacRole,
    moduleId: string,
    accessLevel: AccessLevel | "none",
  ) => Promise<void>;
}

const LEVELS: AccessLevel[] = ["read", "write", "admin"];

export function RolesRbacPanel({
  roles,
  modules,
  onCreateRole,
  onSetPermission,
}: RolesRbacPanelProps) {
  const [selectedRoleId, setSelectedRoleId] = useState(roles[0]?.id ?? "");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!roles.some((r) => r.id === selectedRoleId) && roles[0]?.id) {
      setSelectedRoleId(roles[0].id);
    }
  }, [roles, selectedRoleId]);

  const selectedRole =
    roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await onCreateRole(name, description);
    setName("");
    setDescription("");
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3"
      >
        <input
          type="text"
          required
          placeholder="Role name (e.g. security-auditor)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          placeholder="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Create Role
        </button>
      </form>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <div className="px-1 text-xs font-medium uppercase tracking-wide text-slate-500">
            Directory Roles ({roles.length})
          </div>
          <div className="space-y-2">
            {roles.map((r) => {
              const active = selectedRole?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? "border-blue-600 bg-blue-50/70"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div>
                    <div
                      className={`text-sm font-semibold ${
                        active ? "text-blue-800" : "text-slate-900"
                      }`}
                    >
                      {r.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {r.description || "No description"}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${
                      active
                        ? "border-blue-200 bg-white text-blue-700"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    {r.permissions.length}/{modules.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8">
          {selectedRole ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Permissions for{" "}
                    <span className="font-mono text-blue-700">
                      {selectedRole.name}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedRole.permissions.length} of {modules.length}{" "}
                    applications enabled
                  </p>
                </div>
              </div>

              <ul className="divide-y divide-slate-100">
                {modules.map((m) => {
                  const perm = selectedRole.permissions.find(
                    (p) => p.module_id === m.id,
                  );
                  const enabled = Boolean(perm);
                  const currentLevel = perm?.access_level ?? null;

                  return (
                    <li
                      key={m.id}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            void onSetPermission(
                              selectedRole,
                              m.id,
                              e.target.checked ? "read" : "none",
                            )
                          }
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-blue-600"
                        />
                        <div>
                          <div className="text-sm font-medium text-slate-900">
                            {m.name}
                          </div>
                          <div className="font-mono text-xs text-slate-500">
                            {m.slug}
                          </div>
                        </div>
                      </label>

                      <fieldset
                        aria-label={`${selectedRole.name} access level for ${m.name}`}
                        className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1"
                      >
                        {LEVELS.map((lvl) => {
                          const checked = currentLevel === lvl;
                          return (
                            <label
                              key={lvl}
                              className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                                checked
                                  ? "bg-blue-600 text-white shadow-2xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`perm-${selectedRole.id}-${m.id}`}
                                value={lvl}
                                checked={checked}
                                onChange={() =>
                                  void onSetPermission(selectedRole, m.id, lvl)
                                }
                                className="sr-only"
                              />
                              {lvl}
                            </label>
                          );
                        })}
                      </fieldset>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Select or create a role to configure permissions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
