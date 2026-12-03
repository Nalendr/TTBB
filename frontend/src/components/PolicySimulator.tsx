"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessDecision, AccessLevel, apiFetch } from "@/lib/api";

interface SimUser {
  id: string;
  email: string;
  name: string;
  department?: string;
}

interface SimModule {
  id: string;
  slug: string;
  name: string;
}

interface TraceResult {
  user: { id: string; email: string; name: string; is_active: boolean } | null;
  module: { id: string; slug: string; name: string; is_active: boolean } | null;
  customRule: {
    effect: "ALLOW" | "DENY";
    access_level: AccessLevel;
    reason: string;
    expires_at: string | null;
    is_expired: boolean;
  } | null;
  matchedRoles: Array<{ role_name: string; access_level: AccessLevel }>;
  decision: AccessDecision;
}

export function PolicySimulator({
  users,
  modules,
}: {
  users: SimUser[];
  modules: SimModule[];
}) {
  const [userId, setUserId] = useState(users[0]?.id ?? "");
  const [moduleId, setModuleId] = useState(modules[0]?.id ?? "");
  const [trace, setTrace] = useState<TraceResult | null>(null);
  const [loading, setLoading] = useState(false);

  const runEvaluation = useCallback(async (uid: string, mid: string) => {
    if (!uid || !mid) return;
    setLoading(true);
    try {
      const res = await apiFetch<TraceResult>(
        `/api/admin/evaluate?userId=${encodeURIComponent(uid)}&moduleId=${encodeURIComponent(mid)}`,
      );
      setTrace(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId && users[0]?.id) setUserId(users[0].id);
    if (!moduleId && modules[0]?.id) setModuleId(modules[0].id);
  }, [users, modules, userId, moduleId]);

  useEffect(() => {
    if (userId && moduleId) {
      void runEvaluation(userId, moduleId);
    }
  }, [userId, moduleId, runEvaluation]);

  const statusPassed = Boolean(
    trace?.user?.is_active && trace?.module?.is_active,
  );
  const activeRule =
    trace?.customRule && !trace.customRule.is_expired ? trace.customRule : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-medium text-slate-600">
            Directory User
          </label>
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
                {u.department ? ` — ${u.department}` : ""} ({u.email})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600">
            Target Application
          </label>
          <select
            value={moduleId}
            onChange={(e) => setModuleId(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={() => runEvaluation(userId, moduleId)}
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Evaluating..." : "Re-evaluate Policy"}
          </button>
        </div>
      </div>

      {trace && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Policy Precedence Trace
              </h3>
              <p className="text-xs text-slate-500">
                Deterministic evaluation order: Status → Custom User Rule → RBAC
              </p>
            </div>
            <span
              className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                trace.decision.allowed
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {trace.decision.allowed ? "ALLOW" : "DENY"} ·{" "}
              {trace.decision.source}
              {trace.decision.accessLevel
                ? ` (${trace.decision.accessLevel})`
                : ""}
            </span>
          </div>

          <ol className="mt-5 space-y-3">
            <li className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-700">
                  01 · Account &amp; Application Status
                </span>
                <span
                  className={`text-xs font-medium ${
                    statusPassed ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {statusPassed ? "PASS" : "BLOCKED"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                User:{" "}
                <span className="font-mono">
                  {trace.user?.is_active ? "active" : "suspended"}
                </span>{" "}
                · App:{" "}
                <span className="font-mono">
                  {trace.module?.is_active ? "active" : "disabled"}
                </span>
              </p>
            </li>

            <li className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-700">
                  02 · Custom User Rule Override
                </span>
                <span className="font-mono text-xs text-slate-600">
                  {activeRule
                    ? `${activeRule.effect} (${activeRule.access_level})`
                    : trace.customRule?.is_expired
                      ? "EXPIRED (ignored)"
                      : "NONE"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {activeRule
                  ? activeRule.reason || "Explicit override takes precedence over RBAC."
                  : "No active per-user override; evaluation falls through to RBAC."}
              </p>
            </li>

            <li className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-700">
                  03 · RBAC Role Permissions
                </span>
                <span className="font-mono text-xs text-slate-600">
                  {trace.matchedRoles.length > 0
                    ? `${trace.matchedRoles.length} role match(es)`
                    : "NO MATCH"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {trace.matchedRoles.length > 0
                  ? trace.matchedRoles
                      .map((r) => `${r.role_name} (${r.access_level})`)
                      .join(", ")
                  : "User has no role granting permission to this module."}
              </p>
            </li>

            <li
              className={`rounded-lg border p-4 ${
                trace.decision.allowed
                  ? "border-emerald-200 bg-emerald-50/70"
                  : "border-red-200 bg-red-50/70"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-900">
                  04 · Final Enforcement Verdict
                </span>
                <span className="font-mono text-xs font-semibold text-slate-900">
                  {trace.decision.allowed ? "GRANTED" : "DENIED"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-700">
                {trace.decision.reason}
              </p>
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
