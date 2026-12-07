"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LockIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/ThemeToggle";

function ForbiddenContent() {
  const params = useSearchParams();
  const mod = params.get("module") ?? "Requested Application";
  const reason =
    params.get("reason") ??
    "Access was blocked by your organization's RBAC or user access policy.";

  return (
    <main className="nal-ambient-mesh flex min-h-screen items-center justify-center p-6">
      <div className="fixed right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="nal-card nal-modal-pop relative z-10 w-full max-w-md p-6 shadow-[var(--shadow-overlay)]">
        <div className="flex items-center gap-3">
          <span
            style={{
              backgroundColor: "var(--status-err-bg)",
              borderColor: "var(--status-err-border)",
              color: "var(--status-err-text)",
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl border"
          >
            <LockIcon className="h-4 w-4" />
          </span>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--status-err-text)]">
              403 · Policy Enforcement
            </div>
            <h1 className="text-base font-semibold text-[var(--text-primary)]">
              {mod}
            </h1>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5 text-sm text-[var(--text-secondary)]">
          {reason}
        </div>

        <p className="mt-3 text-xs text-[var(--text-muted)]">
          This access attempt has been recorded in the directory audit log.
          Contact your IAM administrator to request a role assignment or custom
          access rule.
        </p>

        <div className="mt-5 flex items-center gap-3">
          <Link href="/" className="nal-btn-primary px-4 py-2 text-xs">
            Return to Applications
          </Link>
          <Link href="/login" className="nal-btn-secondary px-4 py-2 text-xs">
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
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
          Loading...
        </div>
      }
    >
      <ForbiddenContent />
    </Suspense>
  );
}
