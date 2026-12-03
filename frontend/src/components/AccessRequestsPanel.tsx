"use client";

import { useState } from "react";
import { AccessLevel } from "@/lib/api";

export interface AdminAccessRequest {
  id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  user_department: string;
  module_id: string;
  module_slug: string;
  module_name: string;
  requested_level: AccessLevel;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  review_note: string;
  expires_at: string | null;
  created_at: string;
  reviewed_at: string | null;
}

interface AccessRequestsPanelProps {
  requests: AdminAccessRequest[];
  onReview: (
    id: string,
    dto: {
      decision: "APPROVED" | "REJECTED";
      accessLevel: AccessLevel;
      expiresAt: string | null;
      reviewNote: string;
    },
  ) => Promise<void>;
}

export function AccessRequestsPanel({
  requests,
  onReview,
}: AccessRequestsPanelProps) {
  const [reviewing, setReviewing] = useState<AdminAccessRequest | null>(null);
  const [level, setLevel] = useState<AccessLevel>("read");
  const [expiresAt, setExpiresAt] = useState("");
  const [note, setNote] = useState("");

  function startApprove(req: AdminAccessRequest) {
    setReviewing(req);
    setLevel(req.requested_level);
    setExpiresAt("");
    setNote("");
  }

  async function confirmApprove() {
    if (!reviewing) return;
    await onReview(reviewing.id, {
      decision: "APPROVED",
      accessLevel: level,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      reviewNote: note,
    });
    setReviewing(null);
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Requester</th>
              <th className="px-4 py-3">Application</th>
              <th className="px-4 py-3">Level</th>
              <th className="px-4 py-3">Justification</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {requests.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{r.user_name}</div>
                  <div className="text-xs text-slate-500">
                    {r.user_email} · {r.user_department}
                  </div>
                </td>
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
                <td className="px-4 py-3 text-right">
                  {r.status === "PENDING" ? (
                    <div className="inline-flex gap-2">
                      <button
                        type="button"
                        onClick={() => startApprove(r)}
                        className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onReview(r.id, {
                            decision: "REJECTED",
                            accessLevel: r.requested_level,
                            expiresAt: null,
                            reviewNote: "Rejected by administrator",
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">
                      {r.review_note || "Reviewed"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {requests.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-8 text-center text-sm text-slate-400"
                >
                  No application access requests yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {reviewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setReviewing(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">
              Approve Access — {reviewing.module_name}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Creates a Custom ALLOW rule for {reviewing.user_email}
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Granted Access Level
                </label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as AccessLevel)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="read">read</option>
                  <option value="write">write</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Expiration (optional)
                </label>
                <input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Review Note
                </label>
                <input
                  type="text"
                  placeholder="Optional approval note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewing(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmApprove()}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Grant Access
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
