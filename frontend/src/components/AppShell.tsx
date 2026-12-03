"use client";

import Link from "next/link";
import { ReactNode, useState } from "react";
import { AuthUser } from "@/lib/api";
import {
  ActivityIcon,
  AppsIcon,
  AuditIcon,
  BrandShieldIcon,
  CloseIcon,
  GridIcon,
  InboxIcon,
  LockIcon,
  LogOutIcon,
  MenuIcon,
  ShieldKeyIcon,
  SlidersIcon,
  TraceIcon,
  UsersIcon,
} from "./icons";

export type AdminTabKey =
  | "requests"
  | "rules"
  | "users"
  | "roles"
  | "modules"
  | "sessions"
  | "simulator"
  | "audit";

interface AppShellProps {
  user: AuthUser;
  title: string;
  subtitle?: string;
  activeNav: "apps" | "profile" | AdminTabKey;
  onSelectAdminTab?: (tab: AdminTabKey) => void;
  onLogout: () => void;
  children: ReactNode;
}

const ADMIN_NAV: Array<{
  key: AdminTabKey;
  label: string;
  icon: typeof UsersIcon;
}> = [
  { key: "requests", label: "Access Requests", icon: InboxIcon },
  { key: "rules", label: "Custom User Rules", icon: SlidersIcon },
  { key: "users", label: "Directory Users", icon: UsersIcon },
  { key: "roles", label: "Roles & RBAC", icon: ShieldKeyIcon },
  { key: "modules", label: "SSO Applications", icon: AppsIcon },
  { key: "sessions", label: "Active Sessions", icon: ActivityIcon },
  { key: "simulator", label: "Access Simulator", icon: TraceIcon },
  { key: "audit", label: "Audit Log", icon: AuditIcon },
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function AppShell({
  user,
  title,
  subtitle,
  activeNav,
  onSelectAdminTab,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAdmin = user.roles.includes("admin");

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <BrandShieldIcon className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="text-sm font-semibold text-slate-900">
                Nal Identity
              </div>
              <div className="text-[11px] text-slate-500">Default Directory</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-6 px-3 py-4">
          <div>
            <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Workspace
            </div>
            <div className="space-y-0.5">
              <Link
                href="/"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                  activeNav === "apps"
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <GridIcon className="h-4 w-4 shrink-0" />
                Applications
              </Link>
              <Link
                href="/profile"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                  activeNav === "profile"
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <LockIcon className="h-4 w-4 shrink-0" />
                Account &amp; Security
              </Link>
            </div>
          </div>

          {isAdmin && (
            <div>
              <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Administration
              </div>
              <div className="space-y-0.5">
                {ADMIN_NAV.map((item) => {
                  const IconComp = item.icon;
                  const active = activeNav === item.key;
                  const cls = `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors ${
                    active
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  }`;

                  if (onSelectAdminTab) {
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          onSelectAdminTab(item.key);
                          setMobileOpen(false);
                        }}
                        className={cls}
                      >
                        <IconComp className="h-4 w-4 shrink-0" />
                        {item.label}
                      </button>
                    );
                  }

                  return (
                    <Link
                      key={item.key}
                      href={`/admin?tab=${item.key}`}
                      onClick={() => setMobileOpen(false)}
                      className={cls}
                    >
                      <IconComp className="h-4 w-4 shrink-0" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-xs font-medium text-slate-700">
              OIDC Provider Active
            </span>
          </div>
          <p className="mt-1 font-mono text-[11px] text-slate-500">
            RS256 · PKCE S256
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-slate-200 bg-white">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-sm font-semibold text-slate-900 sm:text-base">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden text-xs text-slate-500 sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
                {initials(user.name)}
              </span>
              <div className="hidden leading-tight sm:block">
                <div className="text-xs font-medium text-slate-900">
                  {user.name}
                </div>
                <div className="text-[11px] text-slate-500">
                  {user.department} · {user.roles.join(", ") || "no role"}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              <LogOutIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
