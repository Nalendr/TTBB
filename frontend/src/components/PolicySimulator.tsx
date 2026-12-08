"use client";

import { CSSProperties, useCallback, useEffect, useState } from "react";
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
    <div className="nal-fade-up space-y-6">
      <div className="nal-card grid gap-4 p-5 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Directory User
          </label>
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="nal-input mt-1.5 w-full px-3 py-2 text-sm"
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
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Target Application
          </label>
          <select
            value={moduleId}
            onChange={(e) => setModuleId(e.target.value)}
            className="nal-input mt-1.5 w-full px-3 py-2 text-sm"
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
            className="nal-btn-primary w-full px-4 py-2 text-sm disabled:opacity-50"
          >
            {loading ? "Evaluating..." : "Re-evaluate Policy"}
          </button>
        </div>
      </div>

      {trace && (
        <div className="nal-card nal-fade-up p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Policy Precedence Trace
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Deterministic evaluation order: Status → Custom User Rule → RBAC
              </p>
            </div>
            <span
              style={
                trace.decision.allowed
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
              className="rounded-md border px-2.5 py-1 text-xs font-semibold"
            >
              {trace.decision.allowed ? "ALLOW" : "DENY"} ·{" "}
              {trace.decision.source}
              {trace.decision.accessLevel
                ? ` (${trace.decision.accessLevel})`
                : ""}
            </span>
          </div>

          <ol className="relative mt-5 ml-2 space-y-3 border-l-2 border-[var(--border-subtle)] pl-5">
            <li
              style={{ "--stagger-i": 0 } as CSSProperties}
              className="nal-stagger relative rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4"
            >
              <span className="absolute -left-[27px] top-4 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--brand-primary)]" />
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  01 · Account &amp; Application Status
                </span>
                <span
                  className={`text-xs font-semibold ${
                    statusPassed
                      ? "text-[var(--status-ok-text)]"
                      : "text-[var(--status-err-text)]"
                  }`}
                >
                  {statusPassed ? "PASS" : "BLOCKED"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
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

            <li
              style={{ "--stagger-i": 1 } as CSSProperties}
              className="nal-stagger relative rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4"
            >
              <span className="absolute -left-[27px] top-4 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--brand-primary)]" />
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  02 · Custom User Rule Override
                </span>
                <span className="font-mono text-xs text-[var(--text-secondary)]">
                  {activeRule
                    ? `${activeRule.effect} (${activeRule.access_level})`
                    : trace.customRule?.is_expired
                      ? "EXPIRED (ignored)"
                      : "NONE"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {activeRule
                  ? activeRule.reason ||
                    "Explicit override takes precedence over RBAC."
                  : "No active per-user override; evaluation falls through to RBAC."}
              </p>
            </li>

            <li
              style={{ "--stagger-i": 2 } as CSSProperties}
              className="nal-stagger relative rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4"
            >
              <span className="absolute -left-[27px] top-4 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--brand-primary)]" />
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  03 · RBAC Role Permissions
                </span>
                <span className="font-mono text-xs text-[var(--text-secondary)]">
                  {trace.matchedRoles.length > 0
                    ? `${trace.matchedRoles.length} role match(es)`
                    : "NO MATCH"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {trace.matchedRoles.length > 0
                  ? trace.matchedRoles
                      .map((r) => `${r.role_name} (${r.access_level})`)
                      .join(", ")
                  : "User has no role granting permission to this module."}
              </p>
            </li>

            <li
              style={
                {
                  "--stagger-i": 3,
                  ...(trace.decision.allowed
                    ? {
                        backgroundColor: "var(--status-ok-bg)",
                        borderColor: "var(--status-ok-border)",
                      }
                    : {
                        backgroundColor: "var(--status-err-bg)",
                        borderColor: "var(--status-err-border)",
                      }),
                } as unknown as CSSProperties
              }
              className="nal-stagger relative rounded-[var(--radius-card)] border p-4"
            >
              <span
                className={`absolute -left-[27px] top-4 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] ${
                  trace.decision.allowed ? "bg-emerald-500" : "bg-red-500"
                }`}
              />
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  04 · Final Enforcement Verdict
                </span>
                <span
                  className={`font-mono text-xs font-semibold ${
                    trace.decision.allowed
                      ? "text-[var(--status-ok-text)]"
                      : "text-[var(--status-err-text)]"
                  }`}
                >
                  {trace.decision.allowed ? "GRANTED" : "DENIED"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {trace.decision.reason}
              </p>
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
