"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccessLevel, apiFetch } from "@/lib/api";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  is_active: boolean;
  roles: Array<{ id: string; name: string }>;
}

interface AdminRole {
  id: string;
  name: string;
  description: string;
  permissions: Array<{ module_id: string; slug: string; access_level: AccessLevel }>;
}

interface AdminModule {
  id: string;
  slug: string;
  name: string;
  description: string;
  base_url: string;
  redirect_uris: string[];
  is_active: boolean;
}

interface AdminRule {
  id: string;
  user_id: string;
  user_email: string;
  module_id: string;
  module_slug: string;
  module_name: string;
  effect: "ALLOW" | "DENY";
  access_level: AccessLevel;
  reason: string;
  expires_at: string | null;
}

interface AuditEntry {
  id: string;
  event: string;
  module_slug: string | null;
  user_email: string | null;
  detail: Record<string, unknown>;
  created_at: string;
}

type Tab = "users" | "roles" | "rules" | "modules" | "audit";

export default function AdminPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("rules");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [modules, setModules] = useState<AdminModule[]>([]);
  const [rules, setRules] = useState<AdminRule[]>([]);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [newUser, setNewUser] = useState({ email: "", name: "", password: "", roleId: "" });
  const [newRole, setNewRole] = useState({ name: "", description: "" });
  const [newModule, setNewModule] = useState({
    slug: "",
    name: "",
    description: "",
    baseUrl: "",
    redirectUri: "",
  });
  const [newRule, setNewRule] = useState<{
    userId: string;
    moduleId: string;
    effect: "ALLOW" | "DENY";
    accessLevel: AccessLevel;
    reason: string;
    expiresAt: string;
  }>({
    userId: "",
    moduleId: "",
    effect: "ALLOW",
    accessLevel: "read",
    reason: "",
    expiresAt: "",
  });

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [u, r, m, ru, l] = await Promise.all([
        apiFetch<AdminUser[]>("/api/admin/users"),
        apiFetch<AdminRole[]>("/api/admin/roles"),
        apiFetch<AdminModule[]>("/api/admin/modules"),
        apiFetch<AdminRule[]>("/api/admin/rules"),
        apiFetch<AuditEntry[]>("/api/admin/audit-logs"),
      ]);
      setUsers(u);
      setRoles(r);
      setModules(m);
      setRules(ru);
      setLogs(l);
      setNewRule((prev) => ({
        ...prev,
        userId: prev.userId || u[0]?.id || "",
        moduleId: prev.moduleId || m[0]?.id || "",
      }));
      setNewUser((prev) => ({ ...prev, roleId: prev.roleId || r[0]?.id || "" }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load admin data";
      if (msg.includes("Authentication") || msg.includes("Admin")) {
        router.replace("/");
        return;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          email: newUser.email,
          name: newUser.name,
          password: newUser.password,
          roleIds: newUser.roleId ? [newUser.roleId] : [],
        }),
      });
      setNewUser({ email: "", name: "", password: "", roleId: roles[0]?.id ?? "" });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create user failed");
    }
  }

  async function toggleUserStatus(user: AdminUser) {
    await apiFetch(`/api/admin/users/${user.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ isActive: !user.is_active }),
    });
    await loadAll();
  }

  async function toggleUserRole(user: AdminUser, roleId: string) {
    const has = user.roles.some((r) => r.id === roleId);
    const next = has
      ? user.roles.filter((r) => r.id !== roleId).map((r) => r.id)
      : [...user.roles.map((r) => r.id), roleId];
    await apiFetch(`/api/admin/users/${user.id}/roles`, {
      method: "PUT",
      body: JSON.stringify({ roleIds: next }),
    });
    await loadAll();
  }

  async function handleCreateRole(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/admin/roles", {
        method: "POST",
        body: JSON.stringify(newRole),
      });
      setNewRole({ name: "", description: "" });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create role failed");
    }
  }

  async function setRoleModuleAccess(
    role: AdminRole,
    moduleId: string,
    accessLevel: AccessLevel | "none",
  ) {
    const next = role.permissions
      .filter((p) => p.module_id !== moduleId)
      .map((p) => ({ moduleId: p.module_id, accessLevel: p.access_level }));
    if (accessLevel !== "none") {
      next.push({ moduleId, accessLevel });
    }
    await apiFetch(`/api/admin/roles/${role.id}/modules`, {
      method: "PUT",
      body: JSON.stringify({ permissions: next }),
    });
    await loadAll();
  }

  async function handleUpsertRule(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/admin/rules", {
        method: "PUT",
        body: JSON.stringify({
          userId: newRule.userId,
          moduleId: newRule.moduleId,
          effect: newRule.effect,
          accessLevel: newRule.accessLevel,
          reason: newRule.reason,
          expiresAt: newRule.expiresAt ? new Date(newRule.expiresAt).toISOString() : null,
        }),
      });
      setNewRule((prev) => ({ ...prev, reason: "", expiresAt: "" }));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save rule failed");
    }
  }

  async function handleDeleteRule(id: string) {
    await apiFetch(`/api/admin/rules/${id}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleCreateModule(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/admin/modules", {
        method: "POST",
        body: JSON.stringify({
          slug: newModule.slug,
          name: newModule.name,
          description: newModule.description,
          baseUrl: newModule.baseUrl,
          redirectUris: newModule.redirectUri ? [newModule.redirectUri] : [],
        }),
      });
      setNewModule({ slug: "", name: "", description: "", baseUrl: "", redirectUri: "" });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create module failed");
    }
  }

  async function toggleModuleActive(mod: AdminModule) {
    await apiFetch(`/api/admin/modules/${mod.id}`, {
      method: "PATCH",
      body: JSON.stringify({ isActive: !mod.is_active }),
    });
    await loadAll();
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-50">
        <p className="text-sm text-neutral-500">Loading Admin Console...</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <h1 className="text-lg font-semibold text-neutral-900">IAM Admin Console</h1>
          <Link
            href="/"
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Back to Portal
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-6">
        <div className="flex flex-wrap gap-2 border-b border-neutral-200 pb-3">
          {(["rules", "users", "roles", "modules", "audit"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium capitalize ${
                tab === t
                  ? "bg-neutral-900 text-white"
                  : "bg-white text-neutral-700 border border-neutral-200 hover:bg-neutral-100"
              }`}
            >
              {t === "rules" ? "Custom Rules" : t === "audit" ? "Audit Logs" : t}
            </button>
          ))}
        </div>

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        {tab === "rules" && (
          <section className="mt-6 space-y-6">
            <form
              onSubmit={handleUpsertRule}
              className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-5 sm:grid-cols-3"
            >
              <select
                value={newRule.userId}
                onChange={(e) => setNewRule({ ...newRule, userId: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.email}
                  </option>
                ))}
              </select>
              <select
                value={newRule.moduleId}
                onChange={(e) => setNewRule({ ...newRule, moduleId: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.slug})
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <select
                  value={newRule.effect}
                  onChange={(e) =>
                    setNewRule({ ...newRule, effect: e.target.value as "ALLOW" | "DENY" })
                  }
                  className="w-1/2 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                >
                  <option value="ALLOW">ALLOW</option>
                  <option value="DENY">DENY</option>
                </select>
                <select
                  value={newRule.accessLevel}
                  onChange={(e) =>
                    setNewRule({ ...newRule, accessLevel: e.target.value as AccessLevel })
                  }
                  className="w-1/2 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                >
                  <option value="read">read</option>
                  <option value="write">write</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <input
                type="text"
                placeholder="Reason (optional)"
                value={newRule.reason}
                onChange={(e) => setNewRule({ ...newRule, reason: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="datetime-local"
                value={newRule.expiresAt}
                onChange={(e) => setNewRule({ ...newRule, expiresAt: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
              >
                Save Custom Rule
              </button>
            </form>

            <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Module</th>
                    <th className="px-4 py-3">Effect</th>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Expires</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">{r.user_email}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.module_slug}</td>
                      <td className="px-4 py-3 font-semibold">
                        <span
                          className={
                            r.effect === "ALLOW" ? "text-blue-700" : "text-red-700"
                          }
                        >
                          {r.effect}
                        </span>
                      </td>
                      <td className="px-4 py-3">{r.access_level}</td>
                      <td className="px-4 py-3 text-neutral-600">{r.reason || "-"}</td>
                      <td className="px-4 py-3 text-xs text-neutral-500">
                        {r.expires_at ? new Date(r.expires_at).toLocaleString() : "Never"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDeleteRule(r.id)}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                  {rules.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-neutral-400">
                        No custom user rules configured.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "users" && (
          <section className="mt-6 space-y-6">
            <form
              onSubmit={handleCreateUser}
              className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-5 sm:grid-cols-5"
            >
              <input
                type="email"
                required
                placeholder="email@nal.local"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                placeholder="Password"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <select
                value={newUser.roleId}
                onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
              >
                Create User
              </button>
            </form>

            <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Roles</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">{u.name}</div>
                        <div className="text-xs text-neutral-500">{u.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          {roles.map((r) => {
                            const active = u.roles.some((ur) => ur.id === r.id);
                            return (
                              <button
                                key={r.id}
                                onClick={() => toggleUserRole(u, r.id)}
                                className={`rounded border px-2 py-0.5 text-xs ${
                                  active
                                    ? "border-neutral-900 bg-neutral-900 text-white"
                                    : "border-neutral-300 text-neutral-600"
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
                          onClick={() => toggleUserStatus(u)}
                          className={`rounded px-2 py-1 text-xs font-medium ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {u.is_active ? "Active" : "Inactive"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "roles" && (
          <section className="mt-6 space-y-6">
            <form
              onSubmit={handleCreateRole}
              className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-5 sm:grid-cols-3"
            >
              <input
                type="text"
                required
                placeholder="Role name (e.g. finance)"
                value={newRole.name}
                onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Description"
                value={newRole.description}
                onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
              >
                Create Role
              </button>
            </form>

            <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Role</th>
                    {modules.map((m) => (
                      <th key={m.id} className="px-4 py-3">
                        {m.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {roles.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">{r.name}</div>
                        <div className="text-xs text-neutral-500">{r.description}</div>
                      </td>
                      {modules.map((m) => {
                        const perm = r.permissions.find((p) => p.module_id === m.id);
                        return (
                          <td key={m.id} className="px-4 py-3">
                            <select
                              value={perm?.access_level ?? "none"}
                              onChange={(e) =>
                                setRoleModuleAccess(
                                  r,
                                  m.id,
                                  e.target.value as AccessLevel | "none",
                                )
                              }
                              className="rounded border border-neutral-300 px-2 py-1 text-xs"
                            >
                              <option value="none">none</option>
                              <option value="read">read</option>
                              <option value="write">write</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "modules" && (
          <section className="mt-6 space-y-6">
            <form
              onSubmit={handleCreateModule}
              className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-5 sm:grid-cols-3"
            >
              <input
                type="text"
                required
                placeholder="slug (client_id, e.g. crm-app)"
                value={newModule.slug}
                onChange={(e) => setNewModule({ ...newModule, slug: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Module Name"
                value={newModule.name}
                onChange={(e) => setNewModule({ ...newModule, name: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Description"
                value={newModule.description}
                onChange={(e) =>
                  setNewModule({ ...newModule, description: e.target.value })
                }
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="url"
                required
                placeholder="Base URL (https://app.example.com)"
                value={newModule.baseUrl}
                onChange={(e) => setNewModule({ ...newModule, baseUrl: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <input
                type="url"
                required
                placeholder="SSO Redirect URI (https://app.example.com/callback)"
                value={newModule.redirectUri}
                onChange={(e) =>
                  setNewModule({ ...newModule, redirectUri: e.target.value })
                }
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
              >
                Register Module
              </button>
            </form>

            <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Module</th>
                    <th className="px-4 py-3">Redirect URIs</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {modules.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium">{m.name}</div>
                        <div className="font-mono text-xs text-neutral-500">{m.slug}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-600">
                        {m.redirect_uris.join(", ")}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => toggleModuleActive(m)}
                          className={`rounded px-2 py-1 text-xs font-medium ${
                            m.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {m.is_active ? "Active" : "Disabled"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "audit" && (
          <section className="mt-6 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Module</th>
                  <th className="px-4 py-3">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 text-xs text-neutral-500">
                      {new Date(l.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      {l.event}
                    </td>
                    <td className="px-4 py-3 text-xs">{l.user_email ?? "-"}</td>
                    <td className="px-4 py-3 font-mono text-xs">{l.module_slug ?? "-"}</td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-600">
                      {JSON.stringify(l.detail)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  );
}
