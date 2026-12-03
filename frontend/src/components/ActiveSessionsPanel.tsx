"use client";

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
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">User</th>
            <th className="px-4 py-3">Department</th>
            <th className="px-4 py-3">IP Address</th>
            <th className="px-4 py-3">Client / Browser</th>
            <th className="px-4 py-3">Signed In</th>
            <th className="px-4 py-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sessions.map((s) => (
            <tr key={s.handle} className="hover:bg-slate-50/70">
              <td className="px-4 py-3">
                <div className="font-medium text-slate-900">{s.name}</div>
                <div className="text-xs text-slate-500">{s.email}</div>
              </td>
              <td className="px-4 py-3 text-xs text-slate-700">
                {s.department}
              </td>
              <td className="px-4 py-3 font-mono text-xs text-slate-700">
                {s.ip}
              </td>
              <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-500">
                {s.userAgent}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                {new Date(s.createdAt).toLocaleString()}
              </td>
              <td className="px-4 py-3 text-right">
                <button
                  type="button"
                  onClick={() => void onRevoke(s.handle)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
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
                className="px-4 py-8 text-center text-sm text-slate-400"
              >
                No active Redis sessions found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
