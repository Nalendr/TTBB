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
import { ThemeToggle } from "./ThemeToggle";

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
  sectionLabel?: string;
  activeNav: "apps" | "profile" | AdminTabKey;
  badges?: Partial<Record<AdminTabKey, number>>;
  onSelectAdminTab?: (tab: AdminTabKey) => void;
  onLogout: () => void;
  children: ReactNode;
}

const ADMIN_GROUPS: Array<{
  title: string;
  items: Array<{
    key: AdminTabKey;
    label: string;
    icon: typeof UsersIcon;
    highlightPositive?: boolean;
  }>;
}> = [
  {
    title: "Identity & Access",
    items: [
      {
        key: "requests",
        label: "Access Requests",
        icon: InboxIcon,
        highlightPositive: true,
      },
      { key: "rules", label: "Custom User Rules", icon: SlidersIcon },
      { key: "users", label: "Directory Users", icon: UsersIcon },
      { key: "roles", label: "Roles & RBAC", icon: ShieldKeyIcon },
    ],
  },
  {
    title: "Apps & Sessions",
    items: [
      { key: "modules", label: "SSO Applications", icon: AppsIcon },
      { key: "sessions", label: "Active Sessions", icon: ActivityIcon },
    ],
  },
  {
    title: "Governance & Audit",
    items: [
      { key: "simulator", label: "Access Simulator", icon: TraceIcon },
      { key: "audit", label: "Audit Log", icon: AuditIcon },
    ],
  },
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
  sectionLabel,
  activeNav,
  badges,
  onSelectAdminTab,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAdmin = user.roles.includes("admin");
  const resolvedSection =
    sectionLabel ??
    (activeNav === "apps" || activeNav === "profile"
      ? "Workspace"
      : "Administration");

  function navItemCls(active: boolean): string {
    return `group relative flex w-full items-center justify-between gap-2 border-2 px-2.5 py-2 text-left text-xs font-bold uppercase tracking-wide transition-all duration-150 ${
      active
        ? "border-[var(--border-ink)] bg-[var(--brand-acid)] text-[#0e0e0e] shadow-[var(--shadow-hard-sm)]"
        : "border-transparent text-[var(--text-secondary)] hover:border-[var(--border-ink)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
    }`;
  }

  function renderAdminBadge(key: AdminTabKey, highlightPositive?: boolean) {
    const count = badges?.[key];
    if (count === undefined || count <= 0) return null;
    if (highlightPositive) {
      return (
        <span
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "var(--status-warn-border)",
            color: "var(--status-warn-text)",
          }}
          className="border-2 px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums"
        >
          {count}
        </span>
      );
    }
    return (
      <span className="border-2 border-[var(--border-ink)] bg-[var(--bg-surface-muted)] px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums text-[var(--text-primary)]">
        {count}
      </span>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-[var(--bg-surface)] transition-colors duration-200">
      <div>
        <div className="flex h-16 items-center justify-between border-b-[3px] border-[var(--border-ink)] px-4">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="nal-brand-badge flex h-9 w-9 items-center justify-center rounded-full text-white transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5">
              <BrandShieldIcon className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="pzn-display text-sm text-[var(--text-primary)]">
                Nal Identity
              </div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                IAM Directory
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="border-2 border-[var(--border-ink)] p-1 text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] lg:hidden"
            aria-label="Close navigation"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-5 px-3 py-4" aria-label="Main navigation">
          <div>
            <div className="px-2.5 pb-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Workspace
            </div>
            <div className="space-y-1">
              <Link
                href="/"
                onClick={() => setMobileOpen(false)}
                className={navItemCls(activeNav === "apps")}
              >
                <span className="flex items-center gap-2.5">
                  <GridIcon className="h-4 w-4 shrink-0" />
                  Applications
                </span>
              </Link>
              <Link
                href="/profile"
                onClick={() => setMobileOpen(false)}
                className={navItemCls(activeNav === "profile")}
              >
                <span className="flex items-center gap-2.5">
                  <LockIcon className="h-4 w-4 shrink-0" />
                  Account &amp; Security
                </span>
              </Link>
            </div>
          </div>

          {isAdmin &&
            ADMIN_GROUPS.map((group) => (
              <div key={group.title}>
                <div className="px-2.5 pb-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  {group.title}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const IconComp = item.icon;
                    const active = activeNav === item.key;

                    if (onSelectAdminTab) {
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            onSelectAdminTab(item.key);
                            setMobileOpen(false);
                          }}
                          className={navItemCls(active)}
                        >
                          <span className="flex items-center gap-2.5">
                            <IconComp className="h-4 w-4 shrink-0" />
                            <span>{item.label}</span>
                          </span>
                          {renderAdminBadge(item.key, item.highlightPositive)}
                        </button>
                      );
                    }

                    return (
                      <Link
                        key={item.key}
                        href={`/admin?tab=${item.key}`}
                        onClick={() => setMobileOpen(false)}
                        className={navItemCls(active)}
                      >
                        <span className="flex items-center gap-2.5">
                          <IconComp className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {renderAdminBadge(item.key, item.highlightPositive)}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
        </nav>
      </div>

      <div className="border-t-[3px] border-[var(--border-ink)] p-3">
        <Link
          href="/profile"
          onClick={() => setMobileOpen(false)}
          className={`flex items-center gap-2.5 border-2 border-[var(--border-ink)] px-3 py-2.5 shadow-[var(--shadow-hard-sm)] transition-all ${
            activeNav === "profile"
              ? "bg-[var(--brand-acid)] text-[#0e0e0e]"
              : "bg-[var(--bg-surface-muted)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-[var(--bg-surface-hover)]"
          }`}
          title="Open Account & Security"
        >
          <span className="nal-brand-badge flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">
            {initials(user.name)}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-xs font-bold uppercase text-[var(--text-primary)]">
              {user.name}
            </div>
            <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
              {user.department} · {user.roles.join(", ") || "no role"}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="pzn-raster flex min-h-screen text-[var(--text-primary)]">
      <aside className="hidden w-64 shrink-0 border-r-[3px] border-[var(--border-ink)] bg-[var(--bg-surface)] lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="nal-drawer-left relative z-50 h-full w-64 border-r-[3px] border-[var(--border-ink)] bg-[var(--bg-surface)]">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b-[3px] border-[var(--border-ink)] bg-[var(--bg-topbar)] px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="border-2 border-[var(--border-ink)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-primary)] shadow-[var(--shadow-hard-sm)] lg:hidden"
              aria-label="Open navigation"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm sm:text-base">
                <span className="hidden font-mono text-xs font-bold uppercase tracking-widest text-[var(--text-muted)] sm:inline">
                  {resolvedSection}
                </span>
                <span className="hidden font-mono text-xs font-bold text-[var(--border-ink)] sm:inline">
                  /
                </span>
                <h1 className="pzn-display truncate text-base sm:text-lg text-[var(--text-primary)]">
                  {title}
                </h1>
              </div>
              {subtitle && (
                <p className="hidden truncate text-xs text-[var(--text-muted)] sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <ThemeToggle />

            <button
              type="button"
              onClick={onLogout}
              className="nal-btn-secondary inline-flex h-9 items-center gap-1.5 px-3 text-xs"
            >
              <LogOutIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="nal-fade-up w-full flex-1 px-4 py-6 sm:px-6 sm:py-7">
          <div className="mx-auto w-full max-w-[1280px] space-y-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
