"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LockIcon } from "@/components/icons";

function ForbiddenContent() {
  const params = useSearchParams();
  const mod = params.get("module") ?? "Requested Application";
  const reason =
    params.get("reason") ??
    "Access was blocked by your organization's RBAC or user access policy.";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700">
            <LockIcon className="h-4 w-4" />
          </span>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-red-700">
              403 · Policy Enforcement
            </div>
            <h1 className="text-base font-semibold text-slate-900">{mod}</h1>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          {reason}
        </div>

        <p className="mt-3 text-xs text-slate-500">
          This access attempt has been recorded in the directory audit log.
          Contact your IAM administrator to request a role assignment or custom
          access rule.
        </p>

        <div className="mt-5 flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            Return to Applications
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Switch Account
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function ForbiddenPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <ForbiddenContent />
    </Suspense>
  );
}
