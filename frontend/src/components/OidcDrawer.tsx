"use client";

import { useState } from "react";
import { API_URL } from "@/lib/api";
import { CheckIcon, CloseIcon, CopyIcon } from "./icons";

export interface OidcModuleInfo {
  id: string;
  slug: string;
  name: string;
  description: string;
  base_url: string;
  redirect_uris: string[];
  is_active: boolean;
}

interface OidcDrawerProps {
  module: OidcModuleInfo | null;
  onClose: () => void;
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3 transition-colors hover:border-[var(--brand-soft-border)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
        >
          {copied ? (
            <>
              <CheckIcon className="h-3 w-3 text-[var(--status-ok-text)]" />
              <span className="text-[var(--status-ok-text)]">Copied</span>
            </>
          ) : (
            <>
              <CopyIcon className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="mt-1 break-all font-mono text-xs text-[var(--text-primary)]">
        {value}
      </div>
    </div>
  );
}

export function OidcDrawer({ module, onClose }: OidcDrawerProps) {
  if (!module) return null;

  const base = `${API_URL}/api/sso`;
  const endpoints: Array<[string, string]> = [
    ["Client ID (slug)", module.slug],
    ["Authorization Endpoint", `${base}/authorize`],
    ["Token Endpoint", `${base}/token`],
    ["UserInfo Endpoint", `${base}/userinfo`],
    ["JWKS URI", `${base}/.well-known/jwks.json`],
    ["OIDC Discovery URL", `${base}/.well-known/openid-configuration`],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside className="nal-drawer-right relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-overlay)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              OIDC Integration — {module.name}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Authorization Code + PKCE (S256) · RS256
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            aria-label="Close drawer"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {endpoints.map(([label, value]) => (
            <CopyRow key={label} label={label} value={value} />
          ))}

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Allowed Redirect URIs
            </div>
            <ul className="mt-1.5 space-y-1">
              {module.redirect_uris.length > 0 ? (
                module.redirect_uris.map((uri) => (
                  <li
                    key={uri}
                    className="break-all font-mono text-xs text-[var(--text-primary)]"
                  >
                    {uri}
                  </li>
                ))
              ) : (
                <li className="text-xs text-[var(--text-muted)]">
                  None configured
                </li>
              )}
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
}
