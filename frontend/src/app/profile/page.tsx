"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AccessLevel, apiFetch, AuthUser, MeResponse } from "@/lib/api";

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

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessions, setSessions] = useState<MySession[]>([]);
  const [requests, setRequests] = useState<MyAccessRequest[]>([]);
  const [loading, setLoading] = useState(true);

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
      setUser(meRes.user);
      setSessions(sessRes);
      setRequests(reqRes);
    } catch {
      router.replace("/login");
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
      setPwMsg({ type: "ok", text: "Password updated successfully." });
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
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Loading Account &amp; Security...</p>
      </main>
    );
  }

  return (
    <AppShell
      user={user}
      title="Account & Security"
      subtitle="Manage password, active sessions, and application access requests"
      activeNav="profile"
      onLogout={handleLogout}
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Change Password
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Minimum 8 characters. Applies across all SSO modules.
          </p>

          <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
            <input
              type="password"
              required
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New password (min 8 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />

            {pwMsg && (
              <p
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  pwMsg.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {pwMsg.text}
              </p>
            )}

            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Update Password
            </button>
          </form>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Active Sessions ({sessions.length})
            </h2>
          </div>
          <ul className="divide-y divide-slate-100">
            {sessions.map((s) => (
              <li
                key={s.handle}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-slate-900">
                      {s.ip}
                    </span>
                    {s.isCurrent && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {s.userAgent}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Signed in {new Date(s.createdAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => revokeSession(s.handle, s.isCurrent)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-12">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">
              My Access Requests ({requests.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Application</th>
                  <th className="px-4 py-2.5">Level</th>
                  <th className="px-4 py-2.5">Justification</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Review Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {r.module_name}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {r.module_slug}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {r.requested_level}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.reason || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded border px-2 py-0.5 text-xs font-semibold ${
                          r.status === "APPROVED"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : r.status === "REJECTED"
                              ? "border-red-200 bg-red-50 text-red-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.review_note || "-"}
                    </td>
                  </tr>
                ))}
                {requests.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-400">
                      No access requests submitted yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
