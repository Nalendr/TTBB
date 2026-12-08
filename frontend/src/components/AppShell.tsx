"use client";

import Link from "next/link";
import { ReactNode, useEffect, useState } from "react";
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
  PaletteIcon,
  PanelLeftIcon,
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
  sectionLabel?: string;
  activeNav: "apps" | "profile" | "appearance" | AdminTabKey;
  badges?: Partial<Record<AdminTabKey, number>>;
  onSelectAdminTab?: (tab: AdminTabKey) => void;
  onLogout: () => void;
  children: ReactNode;
}

const SIDEBAR_STORAGE_KEY = "nal-sidebar-collapsed";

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
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const isAdmin = user.roles.includes("admin");
  const resolvedSection =
    sectionLabel ??
    (activeNav === "apps" ||
    activeNav === "profile" ||
    activeNav === "appearance"
      ? "Workspace"
      : "Administration");

  useEffect(() => {
    try {
      setDesktopCollapsed(localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true");
    } catch {
      // Ignore storage errors
    }
  }, []);

  function toggleDesktopSidebar() {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function navItemCls(active: boolean, compact: boolean): string {
    return `group relative flex w-full items-center ${
      compact ? "justify-center px-0 py-2.5" : "justify-between gap-2 px-2.5 py-2"
    } rounded-[var(--radius-input)] border text-left text-[13px] font-medium transition-all duration-150 ${
      active
        ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] font-semibold text-[var(--brand-soft-text)] shadow-[var(--shadow-hard-sm)]"
        : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
    }`;
  }

  function renderAdminBadge(
    key: AdminTabKey,
    highlightPositive: boolean | undefined,
    compact: boolean,
  ) {
    const count = badges?.[key];
    if (count === undefined || count <= 0) return null;
    if (compact) {
      return (
        <span
          className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${
            highlightPositive ? "bg-amber-500" : "bg-[var(--brand-primary)]"
          }`}
          aria-hidden="true"
        />
      );
    }
    if (highlightPositive) {
      return (
        <span
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "var(--status-warn-border)",
            color: "var(--status-warn-text)",
          }}
          className="nal-badge px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums"
        >
          {count}
        </span>
      );
    }
    return (
      <span className="nal-badge border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums text-[var(--text-secondary)]">
        {count}
      </span>
    );
  }

  function renderSidebar(compact: boolean, isMobileDrawer: boolean) {
    return (
      <div className="flex h-full flex-col justify-between overflow-y-auto bg-[var(--bg-sidebar,var(--bg-surface))] transition-colors duration-200">
        <div>
          <div
            className={`flex h-16 items-center border-b border-[var(--border-subtle)] ${
              compact ? "justify-center px-2" : "justify-between px-4"
            }`}
          >
            <Link
              href="/"
              onClick={() => isMobileDrawer && setMobileOpen(false)}
              title={compact ? "Nal Identity" : undefined}
              className="group flex items-center gap-2.5"
            >
              <span className="nal-brand-badge flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-transform duration-150 group-hover:scale-105">
                <BrandShieldIcon className="h-4 w-4" />
              </span>
              {!compact && (
                <div className="leading-tight">
                  <div className="nal-heading text-sm text-[var(--text-primary)]">
                    Nal Identity
                  </div>
                  <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    IAM Directory
                  </div>
                </div>
              )}
            </Link>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] p-1 text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                aria-label="Close navigation"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            ) : (
              !compact && (
                <button
                  type="button"
                  onClick={toggleDesktopSidebar}
                  className="hidden rounded-[var(--radius-input)] border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] lg:inline-flex"
                  aria-label="Collapse sidebar to logo only"
                  title="Collapse sidebar"
                >
                  <PanelLeftIcon className="h-4 w-4" />
                </button>
              )
            )}
          </div>

          <nav
            className={compact ? "space-y-2 px-2 py-4" : "space-y-5 px-3 py-4"}
            aria-label="Main navigation"
          >
            <div>
              {!compact && (
                <div className="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Workspace
                </div>
              )}
              <div className="space-y-1">
                <Link
                  href="/"
                  onClick={() => isMobileDrawer && setMobileOpen(false)}
                  title={compact ? "Applications" : undefined}
                  aria-label="Applications"
                  className={navItemCls(activeNav === "apps", compact)}
                >
                  <span className="flex items-center gap-2.5">
                    <GridIcon className="h-4 w-4 shrink-0" />
                    {!compact && <span>Applications</span>}
                  </span>
                </Link>
                <Link
                  href="/profile"
                  onClick={() => isMobileDrawer && setMobileOpen(false)}
                  title={compact ? "Account & Security" : undefined}
                  aria-label="Account & Security"
                  className={navItemCls(activeNav === "profile", compact)}
                >
                  <span className="flex items-center gap-2.5">
                    <LockIcon className="h-4 w-4 shrink-0" />
                    {!compact && <span>Account &amp; Security</span>}
                  </span>
                </Link>
                <Link
                  href="/appearance"
                  onClick={() => isMobileDrawer && setMobileOpen(false)}
                  title={compact ? "Theme & Styling" : undefined}
                  aria-label="Theme & Styling"
                  className={navItemCls(activeNav === "appearance", compact)}
                >
                  <span className="flex items-center gap-2.5">
                    <PaletteIcon className="h-4 w-4 shrink-0" />
                    {!compact && <span>Theme &amp; Styling</span>}
                  </span>
                </Link>
              </div>
            </div>

            {isAdmin &&
              ADMIN_GROUPS.map((group) => (
                <div key={group.title}>
                  {compact ? (
                    <div className="my-2 border-t border-[var(--border-subtle)]" />
                  ) : (
                    <div className="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {group.title}
                    </div>
                  )}
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const IconComp = item.icon;
                      const active = activeNav === item.key;

                      if (onSelectAdminTab) {
                        return (
                          <button
                            key={item.key}
                            type="button"
                            title={compact ? item.label : undefined}
                            aria-label={item.label}
                            onClick={() => {
                              onSelectAdminTab(item.key);
                              if (isMobileDrawer) setMobileOpen(false);
                            }}
                            className={navItemCls(active, compact)}
                          >
                            <span className="flex items-center gap-2.5">
                              <IconComp className="h-4 w-4 shrink-0" />
                              {!compact && <span>{item.label}</span>}
                            </span>
                            {renderAdminBadge(
                              item.key,
                              item.highlightPositive,
                              compact,
                            )}
                          </button>
                        );
                      }

                      return (
                        <Link
                          key={item.key}
                          href={`/admin?tab=${item.key}`}
                          title={compact ? item.label : undefined}
                          aria-label={item.label}
                          onClick={() => isMobileDrawer && setMobileOpen(false)}
                          className={navItemCls(active, compact)}
                        >
                          <span className="flex items-center gap-2.5">
                            <IconComp className="h-4 w-4 shrink-0" />
                            {!compact && <span>{item.label}</span>}
                          </span>
                          {renderAdminBadge(
                            item.key,
                            item.highlightPositive,
                            compact,
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
          </nav>
        </div>

        <div className="border-t border-[var(--border-subtle)] p-2.5">
          <Link
            href="/profile"
            onClick={() => isMobileDrawer && setMobileOpen(false)}
            className={`flex items-center ${
              compact ? "justify-center p-1.5" : "gap-2.5 px-3 py-2.5"
            } rounded-[var(--radius-input)] border transition-all ${
              activeNav === "profile"
                ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)]"
            }`}
            title={`${user.name} — Account & Security`}
          >
            <span className="nal-brand-badge flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white">
              {initials(user.name)}
            </span>
            {!compact && (
              <div className="min-w-0 leading-tight">
                <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {user.name}
                </div>
                <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                  {user.department} · {user.roles.join(", ") || "no role"}
                </div>
              </div>
            )}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pzn-raster flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar (collapsible to logo + icon rail) */}
      <aside
        className={`nal-shell-sidebar hidden shrink-0 transition-[width] duration-200 lg:block ${
          desktopCollapsed ? "w-[68px]" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">
          {renderSidebar(desktopCollapsed, false)}
        </div>
      </aside>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="nal-drawer-left nal-shell-sidebar relative z-50 h-full w-64 max-w-[82vw]">
            {renderSidebar(false, true)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="nal-shell-header sticky top-0 z-20 flex h-16 items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="nal-btn-secondary shrink-0 p-1.5 lg:hidden"
              aria-label="Open navigation"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            {desktopCollapsed && (
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                className="nal-btn-secondary hidden shrink-0 p-1.5 lg:inline-flex"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftIcon className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm sm:text-base">
                <span className="hidden font-mono text-xs font-medium uppercase tracking-wider text-[var(--text-muted)] md:inline">
                  {resolvedSection}
                </span>
                <span className="hidden font-mono text-xs text-[var(--border-strong)] md:inline">
                  /
                </span>
                <h1 className="nal-heading truncate text-sm sm:text-lg text-[var(--text-primary)]">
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

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onLogout}
              className="nal-btn-secondary inline-flex h-9 items-center gap-1.5 px-2.5 sm:px-3 text-xs"
              aria-label="Sign out"
            >
              <LogOutIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="nal-fade-up w-full flex-1 px-3 py-4 sm:px-6 sm:py-7">
          <div className="mx-auto w-full max-w-[1280px] space-y-5 sm:space-y-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
