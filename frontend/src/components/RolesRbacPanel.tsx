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
    <div className="nal-fade-up space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          {roles.length} roles · {modules.length} applications
        </p>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="nal-btn-primary px-4 py-2 text-sm"
        >
          Create Role
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="nal-card overflow-hidden lg:col-span-4">
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Directory Roles ({roles.length})
            </h3>
          </div>
          <div className="max-h-[336px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {roles.map((r) => {
              const active = selectedRole?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                    active
                      ? "bg-[var(--brand-soft)]"
                      : "hover:bg-[var(--bg-surface-hover)]"
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`truncate text-sm font-semibold ${
                        active
                          ? "text-[var(--brand-soft-text)]"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {r.name}
                    </div>
                    <div
                      className={`truncate text-xs ${
                        active ? "text-[#22221e]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {r.description || "No description"}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 border-2 px-2 py-0.5 font-mono text-xs font-bold ${
                      active
                        ? "border-[#0e0e0e] bg-[#0e0e0e] text-[#caff33]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {r.permissions.length}/{modules.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="nal-card overflow-hidden lg:col-span-8">
          {selectedRole ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Permissions for{" "}
                  <span className="border-2 border-[var(--border-ink)] bg-[var(--brand-acid)] px-1.5 py-0.5 font-mono lowercase text-[#0e0e0e]">
                    {selectedRole.name}
                  </span>
                </h3>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
                  <span>
                    <strong className="text-[var(--text-secondary)]">read</strong> View ·{" "}
                    <strong className="text-[var(--text-secondary)]">write</strong> CRUD ·{" "}
                    <strong className="text-[var(--text-secondary)]">admin</strong> Full
                  </span>
                  <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono">
                    {selectedRole.permissions.length}/{modules.length}
                  </span>
                </div>
              </div>

              <ul className="max-h-[336px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {modules.map((m) => {
                  const perm = selectedRole.permissions.find(
                    (p) => p.module_id === m.id,
                  );
                  const enabled = Boolean(perm);
                  const currentLevel = perm?.access_level ?? null;

                  return (
                    <li
                      key={m.id}
                      className="flex flex-col gap-2 px-4 py-2.5 transition-colors hover:bg-[var(--bg-surface-hover)] sm:flex-row sm:items-center sm:justify-between"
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
                          className="h-4 w-4 rounded border-[var(--border-strong)] accent-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium leading-tight text-[var(--text-primary)]">
                            {m.name}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {m.slug}
                          </div>
                        </div>
                      </label>

                      <fieldset
                        aria-label={`${selectedRole.name} access level for ${m.name}`}
                        className="inline-flex shrink-0 border-2 border-[var(--border-ink)] bg-[var(--bg-surface-muted)] p-0.5"
                      >
                        {LEVELS.map((lvl) => {
                          const checked = currentLevel === lvl;
                          return (
                            <label
                              key={lvl}
                              className={`cursor-pointer px-2.5 py-1 font-mono text-xs font-bold uppercase transition-all duration-150 ${
                                checked
                                  ? "bg-[var(--brand-primary)] text-white"
                                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              Select or create a role to configure permissions.
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setShowCreateModal(false)}
          />
          <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Create Directory Role
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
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
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="nal-btn-secondary px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="nal-btn-primary px-4 py-2 text-xs"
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
