"use client";

import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AdminTabKey, AppShell } from "@/components/AppShell";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { OidcDrawer, OidcModuleInfo } from "@/components/OidcDrawer";
import { PolicySimulator } from "@/components/PolicySimulator";
import { AccessLevel, apiFetch, AuthUser, MeResponse } from "@/lib/api";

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

const TAB_TITLES: Record<AdminTabKey, { title: string; subtitle: string }> = {
  rules: {
    title: "Custom User Rules",
    subtitle: "Explicit per-user ALLOW / DENY overrides taking precedence over RBAC",
  },
  users: {
    title: "Directory Users",
    subtitle: "Manage identities, active status, and role assignments",
  },
  roles: {
    title: "Roles & RBAC Matrix",
    subtitle: "Configure baseline module permissions per directory role",
  },
  modules: {
    title: "SSO Applications",
    subtitle: "Registered OIDC client applications and redirect URIs",
  },
  simulator: {
    title: "Access Simulator",
    subtitle: "Inspect live policy precedence trace for any user and application",
  },
  audit: {
    title: "Audit Log",
    subtitle: "Recent authentication, SSO authorization, and policy events",
  },
};

const VALID_TABS = new Set<AdminTabKey>([
  "rules",
  "users",
  "roles",
  "modules",
  "simulator",
  "audit",
]);

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function AdminConsoleContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab") as AdminTabKey | null;
  const [tab, setTab] = useState<AdminTabKey>(
    tabParam && VALID_TABS.has(tabParam) ? tabParam : "rules",
  );

  const [me, setMe] = useState<AuthUser | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [modules, setModules] = useState<OidcModuleInfo[]>([]);
  const [rules, setRules] = useState<AdminRule[]>([]);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [userSearch, setUserSearch] = useState("");
  const [ruleSearch, setRuleSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");

  const [showUserModal, setShowUserModal] = useState(false);
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [oidcModule, setOidcModule] = useState<OidcModuleInfo | null>(null);

  const [newUser, setNewUser] = useState({
    email: "",
    name: "",
    password: "",
    roleId: "",
  });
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

  useEffect(() => {
    if (tabParam && VALID_TABS.has(tabParam)) {
      setTab(tabParam);
    }
  }, [tabParam]);

  function selectTab(next: AdminTabKey) {
    setTab(next);
    router.replace(`/admin?tab=${next}`);
  }

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [meRes, u, r, m, ru, l] = await Promise.all([
        apiFetch<MeResponse>("/api/auth/me"),
        apiFetch<AdminUser[]>("/api/admin/users"),
        apiFetch<AdminRole[]>("/api/admin/roles"),
        apiFetch<OidcModuleInfo[]>("/api/admin/modules"),
        apiFetch<AdminRule[]>("/api/admin/rules"),
        apiFetch<AuditEntry[]>("/api/admin/audit-logs"),
      ]);
      setMe(meRes.user);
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
      const msg = err instanceof Error ? err.message : "Failed to load admin console";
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

  async function handleLogout() {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("module_session:") || k.startsWith("pkce:"))
      .forEach((k) => sessionStorage.removeItem(k));
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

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
      setShowUserModal(false);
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
          expiresAt: newRule.expiresAt
            ? new Date(newRule.expiresAt).toISOString()
            : null,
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
      setNewModule({
        slug: "",
        name: "",
        description: "",
        baseUrl: "",
        redirectUri: "",
      });
      setShowModuleModal(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Register app failed");
    }
  }

  async function toggleModuleActive(mod: OidcModuleInfo) {
    await apiFetch(`/api/admin/modules/${mod.id}`, {
      method: "PATCH",
      body: JSON.stringify({ isActive: !mod.is_active }),
    });
    await loadAll();
  }

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q),
    );
  }, [users, userSearch]);

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter(
      (r) =>
        r.user_email.toLowerCase().includes(q) ||
        r.module_slug.toLowerCase().includes(q) ||
        r.effect.toLowerCase().includes(q),
    );
  }, [rules, ruleSearch]);

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.event.toLowerCase().includes(q) ||
        (l.user_email ?? "").toLowerCase().includes(q) ||
        (l.module_slug ?? "").toLowerCase().includes(q),
    );
  }, [logs, auditSearch]);

  if (loading || !me) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Loading IAM Administration...</p>
      </main>
    );
  }

  const headerMeta = TAB_TITLES[tab];

  return (
    <AppShell
      user={me}
      title={headerMeta.title}
      subtitle={headerMeta.subtitle}
      activeNav={tab}
      onSelectAdminTab={selectTab}
      onLogout={handleLogout}
    >
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {tab === "rules" && (
        <div className="space-y-6">
          <form
            onSubmit={handleUpsertRule}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600">
                User
              </label>
              <select
                value={newRule.userId}
                onChange={(e) => setNewRule({ ...newRule, userId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.email}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Application
              </label>
              <select
                value={newRule.moduleId}
                onChange={(e) =>
                  setNewRule({ ...newRule, moduleId: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.slug})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Effect
                </label>
                <select
                  value={newRule.effect}
                  onChange={(e) =>
                    setNewRule({
                      ...newRule,
                      effect: e.target.value as "ALLOW" | "DENY",
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="ALLOW">ALLOW</option>
                  <option value="DENY">DENY</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Access Level
                </label>
                <select
                  value={newRule.accessLevel}
                  onChange={(e) =>
                    setNewRule({
                      ...newRule,
                      accessLevel: e.target.value as AccessLevel,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="read">read</option>
                  <option value="write">write</option>
                  <option value="admin">admin</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Policy Reason
              </label>
              <input
                type="text"
                placeholder="e.g. Q4 finance audit exception"
                value={newRule.reason}
                onChange={(e) => setNewRule({ ...newRule, reason: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Expiration (optional)
              </label>
              <input
                type="datetime-local"
                value={newRule.expiresAt}
                onChange={(e) =>
                  setNewRule({ ...newRule, expiresAt: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Apply Custom Rule
              </button>
            </div>
          </form>

          <div className="flex items-center justify-between gap-4">
            <div className="relative w-full max-w-xs">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                placeholder="Search rules by user or app..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Application</th>
                  <th className="px-4 py-3">Effect</th>
                  <th className="px-4 py-3">Level</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Validity</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRules.map((r) => {
                  const expired = Boolean(
                    r.expires_at && new Date(r.expires_at).getTime() <= Date.now(),
                  );
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {r.user_email}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {r.module_slug}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            r.effect === "ALLOW"
                              ? "border-blue-200 bg-blue-50 text-blue-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          {r.effect}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {r.access_level}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {r.reason || "-"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {r.expires_at ? (
                          <span
                            className={
                              expired ? "text-amber-700" : "text-slate-600"
                            }
                          >
                            {expired ? "Expired · " : "Until "}
                            {new Date(r.expires_at).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-slate-500">Permanent</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(r.id)}
                          className="text-xs font-medium text-red-600 hover:underline"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredRules.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No custom rules match the filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowUserModal(true)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Create User
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Identity</th>
                  <th className="px-4 py-3">Assigned Roles</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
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
                          <div className="text-xs text-slate-500">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {roles.map((r) => {
                          const active = u.roles.some((ur) => ur.id === r.id);
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => toggleUserRole(u, r.id)}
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
                        onClick={() => toggleUserStatus(u)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          u.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-red-200 bg-red-50 text-red-700"
                        }`}
                      >
                        {u.is_active ? "Active" : "Suspended"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "roles" && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateRole}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3"
          >
            <input
              type="text"
              required
              placeholder="Role name (e.g. finance)"
              value={newRole.name}
              onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Description"
              value={newRole.description}
              onChange={(e) =>
                setNewRole({ ...newRole, description: e.target.value })
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Create Role
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Role</th>
                  {modules.map((m) => (
                    <th key={m.id} className="px-4 py-3">
                      {m.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roles.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{r.name}</div>
                      <div className="text-xs text-slate-500">
                        {r.description}
                      </div>
                    </td>
                    {modules.map((m) => {
                      const perm = r.permissions.find(
                        (p) => p.module_id === m.id,
                      );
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
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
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
        </div>
      )}

      {tab === "modules" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowModuleModal(true)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Register SSO App
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Application</th>
                  <th className="px-4 py-3">Redirect URIs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Integration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modules.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{m.name}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {m.slug}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {m.redirect_uris.join(", ") || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleModuleActive(m)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          m.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-red-200 bg-red-50 text-red-700"
                        }`}
                      >
                        {m.is_active ? "Active" : "Disabled"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setOidcModule(m)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        OIDC Config
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "simulator" && (
        <PolicySimulator users={users} modules={modules} />
      )}

      {tab === "audit" && (
        <div className="space-y-4">
          <div className="relative w-full max-w-xs">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter event, user, or module..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Application</th>
                  <th className="px-4 py-3">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((l) => {
                  const denied =
                    l.event.includes("DENIED") ||
                    l.event.includes("FAILED") ||
                    l.event.includes("BLOCKED");
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {new Date(l.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            denied
                              ? "border-red-200 bg-red-50 text-red-700"
                              : "border-slate-200 bg-slate-100 text-slate-800"
                          }`}
                        >
                          {l.event}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {l.user_email ?? "-"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {l.module_slug ?? "-"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {JSON.stringify(l.detail)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setShowUserModal(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-slate-900">
                Create Directory User
              </h2>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <input
                type="email"
                required
                placeholder="email@nal.local"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                placeholder="Initial Password"
                value={newUser.password}
                onChange={(e) =>
                  setNewUser({ ...newUser, password: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={newUser.roleId}
                onChange={(e) =>
                  setNewUser({ ...newUser, roleId: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showModuleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setShowModuleModal(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-slate-900">
                Register OIDC Application
              </h2>
              <button
                type="button"
                onClick={() => setShowModuleModal(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateModule} className="space-y-3">
              <input
                type="text"
                required
                placeholder="client_id / slug (e.g. crm-app)"
                value={newModule.slug}
                onChange={(e) =>
                  setNewModule({ ...newModule, slug: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Application Name"
                value={newModule.name}
                onChange={(e) =>
                  setNewModule({ ...newModule, name: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Description"
                value={newModule.description}
                onChange={(e) =>
                  setNewModule({ ...newModule, description: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="url"
                required
                placeholder="Base URL (https://app.example.com)"
                value={newModule.baseUrl}
                onChange={(e) =>
                  setNewModule({ ...newModule, baseUrl: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="url"
                required
                placeholder="Redirect URI (https://app.example.com/callback)"
                value={newModule.redirectUri}
                onChange={(e) =>
                  setNewModule({ ...newModule, redirectUri: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModuleModal(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Register App
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OidcDrawer module={oidcModule} onClose={() => setOidcModule(null)} />
    </AppShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading Admin Console...
        </div>
      }
    >
      <AdminConsoleContent />
    </Suspense>
  );
}
