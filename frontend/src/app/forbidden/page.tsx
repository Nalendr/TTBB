"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

function ForbiddenContent() {
  const params = useSearchParams();
  const mod = params.get("module") ?? "Requested module";
  const reason = params.get("reason") ?? "You do not have permission to access this module.";

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 p-6">
      <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-sm">
        <span className="inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
          403 Access Denied
        </span>
        <h1 className="mt-3 text-xl font-semibold text-neutral-900">{mod}</h1>
        <p className="mt-2 text-sm text-neutral-600">{reason}</p>
        <div className="mt-5">
          <Link
            href="/"
            className="inline-block rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Back to Portal
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function ForbiddenPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-neutral-500">Loading...</div>}>
      <ForbiddenContent />
    </Suspense>
  );
}
