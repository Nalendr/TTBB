"use client";

import { useState } from "react";
import { AccessLevel } from "@/lib/api";
import { usePagination } from "@/lib/pagination";
import { PaginationBar } from "./PaginationBar";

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
  const {
    pagedItems,
    page,
    setPage,
    pageSize,
    setPageSize,
    total,
    totalPages,
  } = usePagination(requests);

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
    <div className="nal-fade-up space-y-4">
      <div className="nal-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-3">Requester</th>
                <th className="px-4 py-3">Application</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Justification</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {pagedItems.map((r) => (
                <tr
                  key={r.id}
                  className="transition-colors hover:bg-[var(--bg-surface-hover)]"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-[var(--text-primary)]">
                      {r.user_name}
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {r.user_email} · {r.user_department}
                    </div>
                  </td>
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
                  <td className="px-4 py-3 text-right">
                    {r.status === "PENDING" ? (
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => startApprove(r)}
                          className="nal-btn-primary px-2.5 py-1 text-xs"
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
                          className="nal-btn-danger px-3 py-1.5 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[var(--text-muted)]">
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
                    className="px-4 py-8 text-center text-sm text-[var(--text-muted)]"
                  >
                    No application access requests yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          totalPages={totalPages}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {reviewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            onClick={() => setReviewing(null)}
          />
          <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Approve Access — {reviewing.module_name}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Creates a Custom ALLOW rule for {reviewing.user_email}
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Granted Access Level
                </label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as AccessLevel)}
                  className="nal-input mt-1 w-full px-3 py-2 text-sm"
                >
                  <option value="read">read</option>
                  <option value="write">write</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Expiration (optional)
                </label>
                <input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="nal-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Review Note
                </label>
                <input
                  type="text"
                  placeholder="Optional approval note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="nal-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewing(null)}
                  className="nal-btn-secondary px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmApprove()}
                  className="nal-btn-primary px-4 py-2 text-xs"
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
