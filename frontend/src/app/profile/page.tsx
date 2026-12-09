"use client";

import Link from "next/link";
import {
  CSSProperties,
  FormEvent,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PaginationBar } from "@/components/PaginationBar";
import { CheckIcon } from "@/components/icons";
import {
  AccessLevel,
  apiFetch,
  AuthUser,
  clearCachedMe,
  getCachedMe,
  MeResponse,
  setCachedMe,
} from "@/lib/api";
import { usePagination } from "@/lib/pagination";

interface MySession {
  handle: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  isCurrent: boolean;
}

interface MyAccessRequest {
  id: string;
  module_slug: string;
  module_name: string;
  requested_level: AccessLevel;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  review_note: string;
  created_at: string;
}

function summarizeUserAgent(ua: string): string {
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
      ? "Chrome"
      : ua.includes("Firefox/")
        ? "Firefox"
        : ua.includes("Safari/")
          ? "Safari"
          : "Browser";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac OS")
      ? "macOS"
      : ua.includes("Android")
        ? "Android"
        : ua.includes("iPhone") || ua.includes("iPad")
          ? "iOS"
          : ua.includes("Linux")
            ? "Linux"
            : "Device";
  return `${browser} · ${os}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function ProfileContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next");
  const forceParam = searchParams.get("forcePasswordChange") === "1";
  const [user, setUser] = useState<AuthUser | null>(
    () => getCachedMe()?.user ?? null,
  );
  const [sessions, setSessions] = useState<MySession[]>([]);
  const [requests, setRequests] = useState<MyAccessRequest[]>([]);
  const [loading, setLoading] = useState(() => !getCachedMe());
  const sessionPager = usePagination(sessions);
  const requestPager = usePagination(requests);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );

  const loadAll = useCallback(async () => {
    try {
      const [meRes, sessRes, reqRes] = await Promise.all([
        apiFetch<MeResponse>("/api/auth/me"),
        apiFetch<MySession[]>("/api/auth/sessions"),
        apiFetch<MyAccessRequest[]>("/api/auth/access-requests"),
      ]);
      setCachedMe(meRes);
      setUser(meRes.user);
      setSessions(sessRes);
      setRequests(reqRes);
    } catch {
      clearCachedMe();
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleLogout() {
    clearCachedMe();
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("module_session:") || k.startsWith("pkce:"))
      .forEach((k) => sessionStorage.removeItem(k));
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: "err", text: "New passwords do not match" });
      return;
    }
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setUser((prev) =>
        prev ? { ...prev, must_change_password: false } : prev,
      );
      setPwMsg({ type: "ok", text: "Password updated successfully." });
      if (
        nextUrl &&
        (nextUrl.startsWith("/") ||
          nextUrl.startsWith("http://localhost") ||
          nextUrl.startsWith("http://127.0.0.1"))
      ) {
        window.location.href = nextUrl;
      } else if (forceParam) {
        router.push("/");
      }
    } catch (err) {
      setPwMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Password change failed",
      });
    }
  }

  async function revokeSession(handle: string, isCurrent: boolean) {
    await apiFetch(`/api/auth/sessions/${handle}`, { method: "DELETE" });
    if (isCurrent) {
      router.replace("/login");
      return;
    }
    await loadAll();
  }

  if (loading || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <p className="text-sm text-[var(--text-muted)]">
          Loading Account &amp; Security...
        </p>
      </main>
    );
  }

  const meetsLength = newPassword.length >= 8;
  const passwordsMatch =
    newPassword.length > 0 && newPassword === confirmPassword;

  const forcePasswordChange = forceParam || Boolean(user.must_change_password);

  return (
    <AppShell
      user={user}
      title="Account & Security"
      subtitle="Identity details, credentials, active sessions, and access request history"
      activeNav="profile"
      onLogout={handleLogout}
    >
      {forcePasswordChange && (
        <div
          role="alert"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "var(--status-warn-border)",
            color: "var(--status-warn-text)",
          }}
          className="nal-fade-up rounded-[var(--radius-input)] border px-4 py-3 text-xs font-medium"
        >
          Initial password update required. Use your NPK as Current Password and
          set a new password before opening connected applications.
        </div>
      )}

      {/* Identity Overview Card */}
      <section className="nal-card nal-fade-up flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <span className="nal-brand-badge flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-bold text-white">
            {initials(user.name)}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="nal-heading text-lg text-[var(--text-primary)]">
                {user.name}
              </h2>
              {user.npk && (
                <span className="nal-badge border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                  NPK {user.npk}
                </span>
              )}
              <span
                style={{
                  backgroundColor: "var(--status-ok-bg)",
                  borderColor: "var(--status-ok-border)",
                  color: "var(--status-ok-text)",
                }}
                className="nal-badge px-2.5 py-0.5 text-[11px] font-semibold"
              >
                {user.is_active ? "Active" : "Suspended"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {[
                user.is_synthetic_email ? null : user.email,
                user.department,
                user.position ?? null,
                user.company ?? null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {user.roles.map((r) => (
            <span
              key={r}
              className="nal-badge border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-soft-text)]"
            >
              {r}
            </span>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Password Change */}
        <section
          style={{ "--stagger-i": 0 } as CSSProperties}
          className="nal-card nal-stagger p-5 lg:col-span-5"
        >
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Change Password
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Updates your corporate directory password across all connected SSO
            modules.
          </p>

          <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
            <input
              type="password"
              required
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="nal-input w-full px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New password (min 8 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="nal-input w-full px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="nal-input w-full px-3 py-2 text-sm"
            />

            <ul className="space-y-1 rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs">
              <li
                className={`flex items-center gap-2 ${
                  meetsLength
                    ? "text-[var(--status-ok-text)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <CheckIcon className="h-3.5 w-3.5" />
                <span>At least 8 characters</span>
              </li>
              <li
                className={`flex items-center gap-2 ${
                  passwordsMatch
                    ? "text-[var(--status-ok-text)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <CheckIcon className="h-3.5 w-3.5" />
                <span>Confirmation matches new password</span>
              </li>
            </ul>

            {pwMsg && (
              <p
                style={
                  pwMsg.type === "ok"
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
                className="nal-fade-up rounded-[var(--radius-input)] border px-3 py-2 text-xs font-medium"
              >
                {pwMsg.text}
              </p>
            )}

            <button
              type="submit"
              className="nal-btn-primary px-4 py-2 text-xs"
            >
              Update Password
            </button>
          </form>
        </section>

        {/* Active Sessions */}
        <section
          style={{ "--stagger-i": 1 } as CSSProperties}
          className="nal-card nal-stagger overflow-hidden lg:col-span-7"
        >
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-5 py-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Active Sessions ({sessions.length})
            </h2>
          </div>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {sessionPager.pagedItems.map((s) => (
              <li
                key={s.handle}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {summarizeUserAgent(s.userAgent)}
                    </span>
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {s.ip}
                    </span>
                    {s.isCurrent && (
                      <span
                        style={{
                          backgroundColor: "var(--status-ok-bg)",
                          borderColor: "var(--status-ok-border)",
                          color: "var(--status-ok-text)",
                        }}
                        className="nal-badge inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-semibold"
                      >
                        <span className="nal-pulse-dot h-1.5 w-1.5 rounded-full bg-current" />
                        Current Session
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">
                    Signed in {new Date(s.createdAt).toLocaleString()} ·{" "}
                    {s.userAgent}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => revokeSession(s.handle, s.isCurrent)}
                  className="nal-btn-danger px-3 py-1 text-xs"
                >
                  {s.isCurrent ? "Revoke & Sign Out" : "Revoke"}
                </button>
              </li>
            ))}
          </ul>
          <PaginationBar
            page={sessionPager.page}
            totalPages={sessionPager.totalPages}
            pageSize={sessionPager.pageSize}
            total={sessionPager.total}
            onPageChange={sessionPager.setPage}
            onPageSizeChange={sessionPager.setPageSize}
          />
        </section>

        {/* My Access Requests */}
        <section
          style={{ "--stagger-i": 2 } as CSSProperties}
          className="nal-card nal-stagger overflow-hidden lg:col-span-12"
        >
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-5 py-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              My Access Requests ({requests.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Application</th>
                  <th className="px-4 py-2.5">Level</th>
                  <th className="px-4 py-2.5">Justification</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Review Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {requestPager.pagedItems.map((r) => (
                  <tr
                    key={r.id}
                    className="transition-colors hover:bg-[var(--bg-surface-hover)]"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--text-primary)]">
                        {r.module_name}
                      </div>
                      <div className="font-mono text-xs text-[var(--text-muted)]">
                        {r.module_slug}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                      {r.requested_level}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {r.reason || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        style={
                          r.status === "APPROVED"
                            ? {
                                backgroundColor: "var(--status-ok-bg)",
                                borderColor: "var(--status-ok-border)",
                                color: "var(--status-ok-text)",
                              }
                            : r.status === "REJECTED"
                              ? {
                                  backgroundColor: "var(--status-err-bg)",
                                  borderColor: "var(--status-err-border)",
                                  color: "var(--status-err-text)",
                                }
                              : {
                                  backgroundColor: "var(--status-warn-bg)",
                                  borderColor: "var(--status-warn-border)",
                                  color: "var(--status-warn-text)",
                                }
                        }
                        className="rounded border px-2 py-0.5 text-xs font-semibold"
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {r.review_note || "-"}
                    </td>
                  </tr>
                ))}
                {requests.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center">
                      <p className="text-xs text-[var(--text-muted)]">
                        No access requests submitted yet.
                      </p>
                      <Link
                        href="/"
                        className="mt-2 inline-block text-xs font-medium text-[var(--brand-soft-text)] hover:underline"
                      >
                        Browse Applications →
                      </Link>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={requestPager.page}
            totalPages={requestPager.totalPages}
            pageSize={requestPager.pageSize}
            total={requestPager.total}
            onPageChange={requestPager.setPage}
            onPageSizeChange={requestPager.setPageSize}
          />
        </section>
      </div>
    </AppShell>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]">
          <p className="text-sm text-[var(--text-muted)]">
            Loading Account &amp; Security...
          </p>
        </main>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
