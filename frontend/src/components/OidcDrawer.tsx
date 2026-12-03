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
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70"
        >
          {copied ? (
            <>
              <CheckIcon className="h-3 w-3 text-emerald-600" />
              <span className="text-emerald-700">Copied</span>
            </>
          ) : (
            <>
              <CopyIcon className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="mt-1 break-all font-mono text-xs text-slate-900">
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
      <div className="fixed inset-0 bg-slate-900/30" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              OIDC Integration — {module.name}
            </h2>
            <p className="text-xs text-slate-500">
              Authorization Code + PKCE (S256) · RS256
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close drawer"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {endpoints.map(([label, value]) => (
            <CopyRow key={label} label={label} value={value} />
          ))}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Allowed Redirect URIs
            </div>
            <ul className="mt-1.5 space-y-1">
              {module.redirect_uris.length > 0 ? (
                module.redirect_uris.map((uri) => (
                  <li
                    key={uri}
                    className="break-all font-mono text-xs text-slate-900"
                  >
                    {uri}
                  </li>
                ))
              ) : (
                <li className="text-xs text-slate-400">None configured</li>
              )}
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
}
