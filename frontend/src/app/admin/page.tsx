"use client";

import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AccessRequestsPanel,
  AdminAccessRequest,
} from "@/components/AccessRequestsPanel";
import {
  ActiveSessionsPanel,
  AdminSessionRow,
} from "@/components/ActiveSessionsPanel";
import { AdminTabKey, AppShell } from "@/components/AppShell";
import { AuditEntry, AuditLogPanel } from "@/components/AuditLogPanel";
import {
  DepartmentUsersPanel,
  DirectoryUser,
} from "@/components/DepartmentUsersPanel";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { OidcDrawer, OidcModuleInfo } from "@/components/OidcDrawer";
import { PolicySimulator } from "@/components/PolicySimulator";
import { RolesRbacPanel } from "@/components/RolesRbacPanel";
import { AccessLevel, apiFetch, AuthUser, MeResponse } from "@/lib/api";

interface AdminUser {
  id: string;
  email: string;
  npk?: string | null;
  plant_code?: string | null;
  name: string;
  department: string;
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

const TAB_TITLES: Record<AdminTabKey, { title: string; subtitle: string }> = {
  requests: {
    title: "Access Requests",
    subtitle: "Review employee requests for restricted applications",
  },
  rules: {
    title: "Custom User Rules",
    subtitle: "Explicit per-user ALLOW / DENY overrides taking precedence over RBAC",
  },
  users: {
    title: "Directory Users",
    subtitle: "Manage identities, active status, password resets, and role assignments",
  },
  roles: {
    title: "Roles & RBAC Matrix",
    subtitle: "Configure baseline module permissions per directory role",
  },
  modules: {
    title: "SSO Applications",
    subtitle: "Registered OIDC client applications and redirect URIs",
  },
  sessions: {
    title: "Active Sessions",
    subtitle: "Inspect live Redis sessions and force revoke compromised access",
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
  "requests",
  "rules",
  "users",
  "roles",
  "modules",
  "sessions",
  "simulator",
  "audit",
]);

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
  const [requests, setRequests] = useState<AdminAccessRequest[]>([]);
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [ruleSearch, setRuleSearch] = useState("");

  const [showUserModal, setShowUserModal] = useState(false);
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [oidcModule, setOidcModule] = useState<OidcModuleInfo | null>(null);
  const [resetTarget, setResetTarget] = useState<DirectoryUser | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");

  const [newUser, setNewUser] = useState({
    email: "",
    npk: "",
    plantCode: "",
    name: "",
    department: "Engineering",
    password: "",
    roleId: "",
  });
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
      const [meRes, u, r, m, ru, l, reqs, sess] = await Promise.all([
        apiFetch<MeResponse>("/api/auth/me"),
        apiFetch<AdminUser[]>("/api/admin/users"),
        apiFetch<AdminRole[]>("/api/admin/roles"),
        apiFetch<OidcModuleInfo[]>("/api/admin/modules"),
        apiFetch<AdminRule[]>("/api/admin/rules"),
        apiFetch<AuditEntry[]>("/api/admin/audit-logs"),
        apiFetch<AdminAccessRequest[]>("/api/admin/access-requests"),
        apiFetch<AdminSessionRow[]>("/api/admin/sessions"),
      ]);
      setMe(meRes.user);
      setUsers(u);
      setRoles(r);
      setModules(m);
      setRules(ru);
      setLogs(l);
      setRequests(reqs);
      setSessions(sess);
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

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setError("");
    try {
      await apiFetch(`/api/admin/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword: resetPasswordVal }),
      });
      setResetTarget(null);
      setResetPasswordVal("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset password failed");
    }
  }

  async function handleReviewRequest(
    id: string,
    dto: {
      decision: "APPROVED" | "REJECTED";
      accessLevel: AccessLevel;
      expiresAt: string | null;
      reviewNote: string;
    },
  ) {
    setError("");
    await apiFetch(`/api/admin/access-requests/${id}/review`, {
      method: "POST",
      body: JSON.stringify(dto),
    });
    await loadAll();
  }

  async function handleRevokeSession(handle: string) {
    await apiFetch(`/api/admin/sessions/${handle}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          email: newUser.email,
          npk: newUser.npk || undefined,
          plantCode: newUser.plantCode || null,
          name: newUser.name,
          department: newUser.department,
          password: newUser.password,
          roleIds: newUser.roleId ? [newUser.roleId] : [],
        }),
      });
      setNewUser({
        email: "",
        npk: "",
        plantCode: "",
        name: "",
        department: "Engineering",
        password: "",
        roleId: roles[0]?.id ?? "",
      });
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

  async function updateUserPlant(user: AdminUser, plantCode: string | null) {
    await apiFetch(`/api/admin/users/${user.id}/plant`, {
      method: "PATCH",
      body: JSON.stringify({ plantCode }),
    });
    await loadAll();
  }

  async function handleCreateRole(name: string, description: string) {
    setError("");
    try {
      await apiFetch("/api/admin/roles", {
        method: "POST",
        body: JSON.stringify({ name, description }),
      });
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

  if (loading || !me) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <p className="text-sm text-[var(--text-muted)]">
          Loading IAM Administration...
        </p>
      </main>
    );
  }

  const headerMeta = TAB_TITLES[tab];
  const pendingRequestsCount = requests.filter(
    (r) => r.status === "PENDING",
  ).length;
  const activeUsersCount = users.filter((u) => u.is_active).length;

  const adminKpis: Array<{
    key: AdminTabKey;
    label: string;
    value: number;
    sub: string;
    highlightWarn?: boolean;
  }> = [
    {
      key: "requests",
      label: "Pending Requests",
      value: pendingRequestsCount,
      sub: `${requests.length} total submitted`,
      highlightWarn: pendingRequestsCount > 0,
    },
    {
      key: "rules",
      label: "Custom Rules",
      value: rules.length,
      sub: "Per-user overrides",
    },
    {
      key: "users",
      label: "Directory Users",
      value: users.length,
      sub: `${activeUsersCount} active`,
    },
    {
      key: "sessions",
      label: "Active Sessions",
      value: sessions.length,
      sub: "Live Redis handles",
    },
    {
      key: "modules",
      label: "SSO Apps",
      value: modules.length,
      sub: `${modules.filter((m) => m.is_active).length} active`,
    },
  ];

  const rulePreview =
    newRule.effect === "ALLOW"
      ? `Explicitly grants "${newRule.accessLevel}" access to this app (overrides RBAC).`
      : "Blocks SSO login and module access completely (overrides RBAC).";

  return (
    <AppShell
      user={me}
      title={headerMeta.title}
      subtitle={headerMeta.subtitle}
      activeNav={tab}
      badges={{
        requests: pendingRequestsCount,
        sessions: sessions.length,
      }}
      onSelectAdminTab={selectTab}
      onLogout={handleLogout}
    >
      {error && (
        <div
          role="alert"
          style={{
            backgroundColor: "var(--status-err-bg)",
            borderColor: "var(--status-err-border)",
            color: "var(--status-err-text)",
          }}
          className="nal-fade-up mb-4 rounded-[var(--radius-input)] border px-4 py-2.5 text-sm font-medium"
        >
          {error}
        </div>
      )}

      {/* Clickable Admin Overview KPI Strip */}
      <section
        aria-label="Administration summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
      >
        {adminKpis.map((item) => {
          const isCurrent = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => selectTab(item.key)}
              className={`nal-card p-3.5 text-left transition-all duration-150 ${
                isCurrent
                  ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                  : "hover:-translate-y-0.5"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${
                    isCurrent ? "opacity-90" : "text-[var(--text-muted)]"
                  }`}
                >
                  {item.label}
                </span>
                {item.highlightWarn && (
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                )}
              </div>
              <div
                className={`nal-heading mt-1.5 text-2xl tabular-nums ${
                  isCurrent ? "" : "text-[var(--text-primary)]"
                }`}
              >
                {item.value}
              </div>
              <div
                className={`mt-0.5 truncate font-mono text-[11px] ${
                  isCurrent ? "opacity-80" : "text-[var(--text-muted)]"
                }`}
              >
                {item.sub}
              </div>
            </button>
          );
        })}
      </section>

      {tab === "rules" && (
        <div className="nal-fade-up space-y-6">
          <form onSubmit={handleUpsertRule} className="nal-card space-y-5 p-5">
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  1. Target Scope
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      User
                    </label>
                    <select
                      value={newRule.userId}
                      onChange={(e) =>
                        setNewRule({ ...newRule, userId: e.target.value })
                      }
                      className="nal-input mt-1 w-full px-3 py-2 text-sm"
                    >
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Application
                    </label>
                    <select
                      value={newRule.moduleId}
                      onChange={(e) =>
                        setNewRule({ ...newRule, moduleId: e.target.value })
                      }
                      className="nal-input mt-1 w-full px-3 py-2 text-sm"
                    >
                      {modules.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.slug})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4 lg:col-span-7 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  2. Policy Override &amp; Validity
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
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
                      className="nal-input mt-1 w-full px-3 py-2 text-sm"
                    >
                      <option value="ALLOW">ALLOW</option>
                      <option value="DENY">DENY</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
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
                      className="nal-input mt-1 w-full px-3 py-2 text-sm"
                    >
                      <option value="read">read (view only)</option>
                      <option value="write">write (CRUD)</option>
                      <option value="admin">admin (full control)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Policy Reason
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Q4 finance audit exception"
                      value={newRule.reason}
                      onChange={(e) =>
                        setNewRule({ ...newRule, reason: e.target.value })
                      }
                      className="nal-input mt-1 w-full px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Expiration (optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={newRule.expiresAt}
                      onChange={(e) =>
                        setNewRule({ ...newRule, expiresAt: e.target.value })
                      }
                      className="nal-input mt-1 w-full px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <p className="text-xs text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Preview:
                </span>{" "}
                {rulePreview}
              </p>
              <button
                type="submit"
                className="nal-btn-primary px-5 py-2 text-sm"
              >
                Apply Custom Rule
              </button>
            </div>
          </form>

          <div className="flex items-center justify-between gap-4">
            <div className="relative w-full max-w-xs">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                placeholder="Search rules by user or app..."
                className="nal-input w-full py-2 pl-9 pr-8 text-sm"
              />
              {ruleSearch && (
                <button
                  type="button"
                  onClick={() => setRuleSearch("")}
                  aria-label="Clear rules search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="nal-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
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
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredRules.map((r) => {
                    const expired = Boolean(
                      r.expires_at && new Date(r.expires_at).getTime() <= Date.now(),
                    );
                    return (
                      <tr
                        key={r.id}
                        className="transition-colors hover:bg-[var(--bg-surface-hover)]"
                      >
                        <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                          {r.user_email}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                          {r.module_slug}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            style={
                              r.effect === "ALLOW"
                                ? {
                                    backgroundColor: "var(--brand-soft)",
                                    borderColor: "var(--brand-soft-border)",
                                    color: "var(--brand-soft-text)",
                                  }
                                : {
                                    backgroundColor: "var(--status-err-bg)",
                                    borderColor: "var(--status-err-border)",
                                    color: "var(--status-err-text)",
                                  }
                            }
                            className="rounded-md border px-2 py-0.5 text-xs font-semibold"
                          >
                            {r.effect}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                          {r.access_level}
                        </td>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">
                          {r.reason || "-"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {r.expires_at ? (
                            <span
                              className={
                                expired
                                  ? "text-[var(--status-warn-text)]"
                                  : "text-[var(--text-secondary)]"
                              }
                            >
                              {expired ? "Expired · " : "Until "}
                              {new Date(r.expires_at).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">
                              Permanent
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(r.id)}
                            className="text-xs font-medium text-[var(--status-err-text)] hover:underline"
                          >
                            Revoke
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRules.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-8 text-center text-[var(--text-muted)]"
                      >
                        No custom rules match the filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "requests" && (
        <AccessRequestsPanel
          requests={requests}
          onReview={handleReviewRequest}
        />
      )}

      {tab === "users" && (
        <DepartmentUsersPanel
          users={users}
          roles={roles}
          modules={modules}
          rules={rules}
          onToggleRole={toggleUserRole}
          onChangePlant={updateUserPlant}
          onToggleStatus={toggleUserStatus}
          onResetPassword={(u) => {
            setResetPasswordVal("");
            setResetTarget(u);
          }}
          onOpenCreateUser={() => setShowUserModal(true)}
        />
      )}

      {tab === "roles" && (
        <RolesRbacPanel
          roles={roles}
          modules={modules}
          onCreateRole={handleCreateRole}
          onSetPermission={setRoleModuleAccess}
        />
      )}

      {tab === "modules" && (
        <div className="nal-fade-up space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowModuleModal(true)}
              className="nal-btn-primary px-4 py-2 text-sm"
            >
              Register SSO App
            </button>
          </div>

          <div className="nal-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Application</th>
                    <th className="px-4 py-3">Redirect URIs</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Integration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {modules.map((m) => (
                    <tr
                      key={m.id}
                      className="transition-colors hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">
                          {m.name}
                        </div>
                        <div className="font-mono text-xs text-[var(--text-muted)]">
                          {m.slug}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                        {m.redirect_uris.join(", ") || "-"}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleModuleActive(m)}
                          style={
                            m.is_active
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
                          {m.is_active ? "Active" : "Disabled"}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setOidcModule(m)}
                          className="nal-btn-secondary px-3 py-1.5 text-xs"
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
        </div>
      )}

      {tab === "sessions" && (
        <ActiveSessionsPanel
          sessions={sessions}
          onRevoke={handleRevokeSession}
        />
      )}

      {tab === "simulator" && (
        <PolicySimulator users={users} modules={modules} />
      )}

      {tab === "audit" && (
        <AuditLogPanel
          logs={logs}
          users={users}
          roles={roles}
          modules={modules}
        />
      )}

      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setShowUserModal(false)}
          />
          <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Create Directory User
              </h2>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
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
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="NPK (optional, e.g. 000255)"
                value={newUser.npk}
                onChange={(e) => setNewUser({ ...newUser, npk: e.target.value })}
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Department (e.g. Engineering)"
                value={newUser.department}
                onChange={(e) =>
                  setNewUser({ ...newUser, department: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                placeholder="Initial Password"
                value={newUser.password}
                onChange={(e) =>
                  setNewUser({ ...newUser, password: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <select
                value={newUser.roleId}
                onChange={(e) =>
                  setNewUser({ ...newUser, roleId: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <select
                value={newUser.plantCode}
                onChange={(e) =>
                  setNewUser({ ...newUser, plantCode: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              >
                <option value="">Plant: Auto (default by role)</option>
                <option value="UNIT">Plant: UNIT</option>
                <option value="BODY">Plant: BODY</option>
                <option value="ELECTRIC">Plant: ELECTRIC</option>
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="nal-btn-secondary px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="nal-btn-primary px-4 py-2 text-xs"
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
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setShowModuleModal(false)}
          />
          <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Register OIDC Application
              </h2>
              <button
                type="button"
                onClick={() => setShowModuleModal(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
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
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Application Name"
                value={newModule.name}
                onChange={(e) =>
                  setNewModule({ ...newModule, name: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Description"
                value={newModule.description}
                onChange={(e) =>
                  setNewModule({ ...newModule, description: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="url"
                required
                placeholder="Base URL (https://app.example.com)"
                value={newModule.baseUrl}
                onChange={(e) =>
                  setNewModule({ ...newModule, baseUrl: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <input
                type="url"
                required
                placeholder="Redirect URI (https://app.example.com/callback)"
                value={newModule.redirectUri}
                onChange={(e) =>
                  setNewModule({ ...newModule, redirectUri: e.target.value })
                }
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModuleModal(false)}
                  className="nal-btn-secondary px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="nal-btn-primary px-4 py-2 text-xs"
                >
                  Register App
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OidcDrawer module={oidcModule} onClose={() => setOidcModule(null)} />

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setResetTarget(null)}
          />
          <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-center justify-between pb-3">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Reset Password — {resetTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs text-[var(--text-muted)]">
              Setting a new password for {resetTarget.email} will revoke all
              active sessions.
            </p>
            <form onSubmit={handleResetPassword} className="space-y-3">
              <input
                type="password"
                required
                minLength={8}
                placeholder="New password (min 8 chars)"
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                className="nal-input w-full px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="nal-btn-secondary px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="nal-btn-primary px-4 py-2 text-xs"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
          Loading Admin Console...
        </div>
      }
    >
      <AdminConsoleContent />
    </Suspense>
  );
}
