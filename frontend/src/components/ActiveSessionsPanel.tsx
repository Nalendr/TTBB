"use client";

import { usePagination } from "@/lib/pagination";
import { PaginationBar } from "./PaginationBar";

export interface AdminSessionRow {
  handle: string;
  userId: string;
  email: string;
  name: string;
  department: string;
  ip: string;
  userAgent: string;
  createdAt: string;
}

export function ActiveSessionsPanel({
  sessions,
  onRevoke,
}: {
  sessions: AdminSessionRow[];
  onRevoke: (handle: string) => Promise<void>;
}) {
  const {
    pagedItems,
    page,
    setPage,
    pageSize,
    setPageSize,
    total,
    totalPages,
  } = usePagination(sessions);

  return (
    <div className="nal-card nal-fade-up overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">IP Address</th>
              <th className="px-4 py-3">Client / Browser</th>
              <th className="px-4 py-3">Signed In</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {pagedItems.map((s) => (
              <tr
                key={s.handle}
                className="transition-colors hover:bg-[var(--bg-surface-hover)]"
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-[var(--text-primary)]">
                    {s.name}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {s.email}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                  {s.department}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                  {s.ip}
                </td>
                <td className="max-w-xs truncate px-4 py-3 text-xs text-[var(--text-muted)]">
                  {s.userAgent}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-muted)]">
                  {new Date(s.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void onRevoke(s.handle)}
                    className="nal-btn-danger px-3 py-1 text-xs"
                  >
                    Force Revoke
                  </button>
                </td>
              </tr>
            ))}
            {sessions.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-8 text-center text-sm text-[var(--text-muted)]"
                >
                  No active Redis sessions found.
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
  );
}
