"use client";

import { FormEvent, useEffect, useState } from "react";
import { AccessLevel } from "@/lib/api";
import { CloseIcon } from "./icons";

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
  const [showCreateModal, setShowCreateModal] = useState(false);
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
    setShowCreateModal(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {roles.length} roles · {modules.length} applications
        </p>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Create Role
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-4">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Directory Roles ({roles.length})
            </h3>
          </div>
          <div className="max-h-[336px] divide-y divide-slate-100 overflow-y-auto">
            {roles.map((r) => {
              const active = selectedRole?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                    active ? "bg-blue-50/80" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`truncate text-sm font-semibold ${
                        active ? "text-blue-700" : "text-slate-900"
                      }`}
                    >
                      {r.name}
                    </div>
                    <div className="truncate text-xs text-slate-500">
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

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-8">
          {selectedRole ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Permissions for{" "}
                  <span className="font-mono lowercase text-blue-700">
                    {selectedRole.name}
                  </span>
                </h3>
                <span className="text-xs text-slate-500">
                  {selectedRole.permissions.length} of {modules.length} enabled
                </span>
              </div>

              <ul className="max-h-[336px] divide-y divide-slate-100 overflow-y-auto">
                {modules.map((m) => {
                  const perm = selectedRole.permissions.find(
                    (p) => p.module_id === m.id,
                  );
                  const enabled = Boolean(perm);
                  const currentLevel = perm?.access_level ?? null;

                  return (
                    <li
                      key={m.id}
                      className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <label className="flex cursor-pointer items-center gap-3">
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
                          className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium leading-tight text-slate-900">
                            {m.name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {m.slug}
                          </div>
                        </div>
                      </label>

                      <fieldset
                        aria-label={`${selectedRole.name} access level for ${m.name}`}
                        className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                      >
                        {LEVELS.map((lvl) => {
                          const checked = currentLevel === lvl;
                          return (
                            <label
                              key={lvl}
                              className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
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
            </>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Select or create a role to configure permissions.
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setShowCreateModal(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-slate-900">
                Create Directory Role
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Role name (e.g. security-auditor)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
