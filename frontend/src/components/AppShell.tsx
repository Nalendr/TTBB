"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  apiFetch,
  AuthUser,
  getCachedPendingRequests,
  PendingAccessSummary,
  setCachedPendingRequests,
} from "@/lib/api";
import {
  ActivityIcon,
  AppsIcon,
  AuditIcon,
  BellIcon,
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
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [pendingList, setPendingList] = useState<PendingAccessSummary[]>(
    () => getCachedPendingRequests() ?? [],
  );
  const notifRef = useRef<HTMLDivElement>(null);

  const isAdmin = user.roles.includes("admin");
  const resolvedSection =
    sectionLabel ??
    (activeNav === "apps" ||
    activeNav === "profile" ||
    activeNav === "appearance"
      ? "Workspace"
      : "Administration");

  useEffect(() => {
    if (!isAdmin) return;
    if (badges?.requests !== undefined) {
      const cached = getCachedPendingRequests();
      if (cached) setPendingList(cached);
      return;
    }
    let active = true;
    apiFetch<PendingAccessSummary[]>("/api/admin/access-requests")
      .then((res) => {
        if (!active) return;
        setCachedPendingRequests(res);
        setPendingList(res.filter((r) => r.status === "PENDING"));
      })
      .catch(() => {
        // Ignore transient notification poll failure
      });
    return () => {
      active = false;
    };
  }, [isAdmin, badges?.requests]);

  useEffect(() => {
    if (!notifOpen) return;
    function onDocClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setNotifOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [notifOpen]);

  const pendingCount =
    badges?.requests !== undefined ? badges.requests : pendingList.length;

  function goToRequests() {
    setNotifOpen(false);
    if (onSelectAdminTab) {
      onSelectAdminTab("requests");
    } else {
      router.push("/admin?tab=requests");
    }
  }

  function toggleDesktopSidebar() {
    const root = document.documentElement;
    const isCollapsed = root.dataset.sidebar === "collapsed";
    if (isCollapsed) {
      delete root.dataset.sidebar;
    } else {
      root.dataset.sidebar = "collapsed";
    }
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(!isCollapsed));
    } catch {
      // Ignore storage errors
    }
  }

  function navItemCls(active: boolean, isMobileDrawer: boolean): string {
    return `group relative flex w-full items-center justify-between gap-2 px-2.5 py-2 ${
      isMobileDrawer ? "" : "nal-sb-center"
    } rounded-[var(--radius-input)] border text-left text-[13px] font-medium transition-colors duration-150 ${
      active
        ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] font-semibold text-[var(--brand-soft-text)] shadow-[var(--shadow-hard-sm)]"
        : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
    }`;
  }

  function renderAdminBadge(key: AdminTabKey, isMobileDrawer: boolean) {
    if (key !== "requests") return null;
    const count = pendingCount;
    if (count <= 0) return null;

    const badgeEl = (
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

    if (isMobileDrawer) return badgeEl;

    return (
      <>
        <span className="nal-sb-expanded">{badgeEl}</span>
        <span
          className="nal-sb-collapsed absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500"
          aria-hidden="true"
        />
      </>
    );
  }

  function renderSidebar(isMobileDrawer: boolean) {
    const expCls = isMobileDrawer ? "" : "nal-sb-expanded";
    const colCls = isMobileDrawer ? "hidden" : "nal-sb-collapsed";

    return (
      <div className="flex h-full flex-col justify-between overflow-y-auto bg-[var(--bg-sidebar,var(--bg-surface))]">
        <div>
          <div
            className={`flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-4 ${
              isMobileDrawer ? "" : "nal-sb-center"
            }`}
          >
            <Link
              href="/"
              onClick={() => isMobileDrawer && setMobileOpen(false)}
              title="Nal Identity"
              className="group flex items-center gap-2.5"
            >
              <span className="nal-brand-badge flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-transform duration-150 group-hover:scale-105">
                <BrandShieldIcon className="h-4 w-4" />
              </span>
              <div className={`${expCls} leading-tight`}>
                <div className="nal-heading text-sm text-[var(--text-primary)]">
                  Nal Identity
                </div>
                <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  IAM Directory
                </div>
              </div>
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
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                className="nal-sb-expanded hidden rounded-[var(--radius-input)] border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] lg:inline-flex"
                aria-label="Collapse sidebar to logo only"
                title="Collapse sidebar"
              >
                <PanelLeftIcon className="h-4 w-4" />
              </button>
            )}
          </div>

          <nav className="space-y-4 px-2.5 py-4" aria-label="Main navigation">
            <div>
              <div
                className={`${expCls} px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]`}
              >
                Workspace
              </div>
              <div className="space-y-1">
                <Link
                  href="/"
                  onClick={() => isMobileDrawer && setMobileOpen(false)}
                  title="Applications"
                  aria-label="Applications"
                  className={navItemCls(activeNav === "apps", isMobileDrawer)}
                >
                  <span className="flex items-center gap-2.5">
                    <GridIcon className="h-4 w-4 shrink-0" />
                    <span className={expCls}>Applications</span>
                  </span>
                </Link>
                <Link
                  href="/profile"
                  onClick={() => isMobileDrawer && setMobileOpen(false)}
                  title="Account & Security"
                  aria-label="Account & Security"
                  className={navItemCls(activeNav === "profile", isMobileDrawer)}
                >
                  <span className="flex items-center gap-2.5">
                    <LockIcon className="h-4 w-4 shrink-0" />
                    <span className={expCls}>Account &amp; Security</span>
                  </span>
                </Link>
                <Link
                  href="/appearance"
                  onClick={() => isMobileDrawer && setMobileOpen(false)}
                  title="Theme & Styling"
                  aria-label="Theme & Styling"
                  className={navItemCls(
                    activeNav === "appearance",
                    isMobileDrawer,
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <PaletteIcon className="h-4 w-4 shrink-0" />
                    <span className={expCls}>Theme &amp; Styling</span>
                  </span>
                </Link>
              </div>
            </div>

            {isAdmin &&
              ADMIN_GROUPS.map((group) => (
                <div key={group.title}>
                  <div
                    className={`${colCls} my-2 border-t border-[var(--border-subtle)]`}
                  />
                  <div
                    className={`${expCls} px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]`}
                  >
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
                            title={item.label}
                            aria-label={item.label}
                            onClick={() => {
                              onSelectAdminTab(item.key);
                              if (isMobileDrawer) setMobileOpen(false);
                            }}
                            className={navItemCls(active, isMobileDrawer)}
                          >
                            <span className="flex items-center gap-2.5">
                              <IconComp className="h-4 w-4 shrink-0" />
                              <span className={expCls}>{item.label}</span>
                            </span>
                            {renderAdminBadge(item.key, isMobileDrawer)}
                          </button>
                        );
                      }

                      return (
                        <Link
                          key={item.key}
                          href={`/admin?tab=${item.key}`}
                          title={item.label}
                          aria-label={item.label}
                          onClick={() => isMobileDrawer && setMobileOpen(false)}
                          className={navItemCls(active, isMobileDrawer)}
                        >
                          <span className="flex items-center gap-2.5">
                            <IconComp className="h-4 w-4 shrink-0" />
                            <span className={expCls}>{item.label}</span>
                          </span>
                          {renderAdminBadge(item.key, isMobileDrawer)}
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
            className={`flex items-center gap-2.5 px-3 py-2.5 ${
              isMobileDrawer ? "" : "nal-sb-center"
            } rounded-[var(--radius-input)] border transition-colors ${
              activeNav === "profile"
                ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)]"
            }`}
            title={`${user.name} — Account & Security`}
          >
            <span className="nal-brand-badge flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white">
              {initials(user.name)}
            </span>
            <div className={`${expCls} min-w-0 leading-tight`}>
              <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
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
  }

  return (
    <div className="pzn-raster flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar (width controlled synchronously via html[data-sidebar="collapsed"]) */}
      <aside className="nal-desktop-aside nal-shell-sidebar hidden shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{renderSidebar(false)}</div>
      </aside>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="nal-drawer-left nal-shell-sidebar relative z-50 h-full w-64 max-w-[82vw]">
            {renderSidebar(true)}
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
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              className="nal-sb-collapsed nal-btn-secondary hidden shrink-0 p-1.5 lg:inline-flex"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftIcon className="h-4 w-4" />
            </button>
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
            {isAdmin && (
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-expanded={notifOpen}
                  aria-label="Admin notifications"
                  title="Access Request Notifications"
                  className="nal-btn-secondary relative inline-flex h-9 w-9 items-center justify-center p-0"
                >
                  <BellIcon className="h-4 w-4" />
                  {pendingCount > 0 && (
                    <span
                      style={{
                        backgroundColor: "var(--status-warn-bg)",
                        borderColor: "var(--status-warn-border)",
                        color: "var(--status-warn-text)",
                      }}
                      className="nal-badge absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center px-1 font-mono text-[10px] font-bold tabular-nums"
                    >
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="nal-card nal-modal-pop absolute right-0 z-50 mt-2 w-80 max-w-[90vw] p-3">
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Access Request Notifications
                      </span>
                      <span
                        style={
                          pendingCount > 0
                            ? {
                                backgroundColor: "var(--status-warn-bg)",
                                borderColor: "var(--status-warn-border)",
                                color: "var(--status-warn-text)",
                              }
                            : {
                                backgroundColor: "var(--status-neutral-bg)",
                                borderColor: "var(--status-neutral-border)",
                                color: "var(--status-neutral-text)",
                              }
                        }
                        className="nal-badge px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                      >
                        {pendingCount} pending
                      </span>
                    </div>

                    {pendingList.length > 0 ? (
                      <ul className="mt-2 max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                        {pendingList.slice(0, 5).map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={goToRequests}
                              className="flex w-full items-start justify-between gap-2 rounded-[var(--radius-input)] px-2 py-2 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                  {item.user_name}
                                </div>
                                <div className="truncate text-[11px] text-[var(--text-muted)]">
                                  {item.module_name} ·{" "}
                                  <span className="font-mono">
                                    {item.requested_level}
                                  </span>
                                </div>
                              </div>
                              <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                                {item.user_department}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="py-5 text-center text-xs text-[var(--text-muted)]">
                        No pending access requests right now.
                      </p>
                    )}

                    <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                      <button
                        type="button"
                        onClick={goToRequests}
                        className="nal-btn-primary w-full px-3 py-1.5 text-xs"
                      >
                        Review Access Requests -&gt;
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <ThemeToggle />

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

        <main className="w-full flex-1 px-3 py-4 sm:px-6 sm:py-7">
          <div className="mx-auto w-full max-w-[1280px] space-y-5 sm:space-y-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
