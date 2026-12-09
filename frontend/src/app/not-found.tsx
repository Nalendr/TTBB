"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export default function NotFound() {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <main
      className="min-h-screen flex items-center justify-center px-4 py-12"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <div className="nal-card w-full max-w-md p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2.5">
            <span className="nal-brand-badge inline-flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold">
              N
            </span>
            <span
              className="text-sm font-semibold tracking-tight"
              style={{ color: "var(--text-primary)" }}
            >
              Nal Identity
            </span>
          </div>
          <span
            className="nal-badge px-2.5 py-0.5 text-xs font-semibold"
            style={{
              backgroundColor: "var(--status-err-bg)",
              borderColor: "var(--status-err-border)",
              color: "var(--status-err-text)",
            }}
          >
            HTTP 404 · Not Found
          </span>
        </div>

        <h1
          className="text-2xl font-bold tracking-tight mb-2"
          style={{ color: "var(--text-primary)" }}
        >
          Page not found
        </h1>
        <p className="text-sm leading-relaxed mb-5" style={{ color: "var(--text-secondary)" }}>
          The page you requested does not exist or is unavailable. Check the URL or return to the
          portal.
        </p>

        {pathname ? (
          <div
            className="nal-code-block px-3 py-2 text-xs font-mono break-all mb-6"
            aria-label="Requested path"
          >
            {pathname}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/"
            className="nal-btn-primary inline-flex items-center justify-center px-4 py-2 text-sm"
          >
            Back to Portal
          </Link>
          <button
            type="button"
            onClick={() => router.back()}
            className="nal-btn-secondary inline-flex items-center justify-center px-4 py-2 text-sm cursor-pointer"
          >
            Go Back
          </button>
          <Link
            href="/login"
            className="ml-auto text-xs font-medium underline underline-offset-4 transition-opacity hover:opacity-80"
            style={{ color: "var(--text-muted)" }}
          >
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
