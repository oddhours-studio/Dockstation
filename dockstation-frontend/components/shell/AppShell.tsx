"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Calendar,
  Code2,
  Compass,
  Home,
  LogOut,
  Menu,
  PanelLeftClose,
  Sparkles,
  Target,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { MOTION_TRANSITIONS } from "@/lib/motion";
import { WORKSPACE_NAV_ITEMS } from "@/lib/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  getWeeklyReview,
  getWeeklyReviewSnapshot,
  revalidateWeeklyReviews,
  subscribeWeeklyReview,
} from "@/lib/api";
import { formatIsoDate, getTodayKolkataIso } from "@/lib/format";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";
import { SidebarWeeklySummary } from "@/components/shell/SidebarWeeklySummary";

function NavIcon({ id, active }: { id: string; active: boolean }) {
  const cls = `size-[18px] shrink-0 ${active ? "text-on-surface" : "text-on-surface-variant"}`;
  const strokeWidth = active ? 2.2 : 1.75;
  switch (id) {
    case "home":
      return <Home className={cls} strokeWidth={strokeWidth} aria-hidden="true" />;
    case "goals":
      return <Target className={cls} strokeWidth={strokeWidth} aria-hidden="true" />;
    case "ce":
      return <Compass className={cls} strokeWidth={strokeWidth} aria-hidden="true" />;
    case "placement":
      return <Code2 className={cls} strokeWidth={strokeWidth} aria-hidden="true" />;
    case "social":
      return <Users className={cls} strokeWidth={strokeWidth} aria-hidden="true" />;
    case "calendar":
      return <Calendar className={cls} strokeWidth={strokeWidth} aria-hidden="true" />;
    default:
      return <Sparkles className={cls} strokeWidth={strokeWidth} aria-hidden="true" />;
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const { signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const summary = useSyncExternalStore(
    subscribeWeeklyReview,
    getWeeklyReviewSnapshot,
    () => undefined,
  );
  const dateLabel = formatIsoDate(summary?.asOfDate ?? getTodayKolkataIso());

  useEffect(() => {
    void getWeeklyReview().catch(() => {});
  }, []);
  useFocusRevalidation(revalidateWeeklyReviews);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  }

  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const desktopMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const wasDrawerOpenRef = useRef(false);

  // Restore focus to mobile drawer trigger when drawer closes
  useEffect(() => {
    if (wasDrawerOpenRef.current && !drawerOpen) {
      mobileMenuTriggerRef.current?.focus();
    }
    wasDrawerOpenRef.current = drawerOpen;
  }, [drawerOpen]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-surface text-on-surface overflow-x-clip">
      {/* Desktop Collapsible Sidebar (w-60 = 240px) */}
      <motion.aside
        initial={false}
        animate={{
          width: sidebarOpen ? 240 : 0,
          opacity: sidebarOpen ? 1 : 0,
        }}
        transition={MOTION_TRANSITIONS.scheduleShift}
        aria-hidden={!sidebarOpen}
        className="hidden lg:flex lg:sticky lg:top-0 lg:h-dvh lg:self-start shrink-0 overflow-hidden border-r border-outline-variant bg-surface"
      >
        <div className="w-[240px] h-full overflow-y-auto p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-8">
            <div className="flex items-center justify-between gap-2">
              <Link
                href="/"
                className="font-display text-[26px] leading-[32px] text-on-surface tracking-normal rounded"
              >
                Dockstation
              </Link>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={MOTION_TRANSITIONS.stateChange}
                onClick={() => {
                  setSidebarOpen(false);
                  requestAnimationFrame(() =>
                    desktopMenuTriggerRef.current?.focus(),
                  );
                }}
                aria-label="Hide sidebar"
                tabIndex={sidebarOpen ? 0 : -1}
                className="inline-flex items-center justify-center w-9 h-9 rounded text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
              >
                <PanelLeftClose className="size-5" aria-hidden="true" />
              </motion.button>
            </div>

            <nav aria-label="Primary workspaces" className="flex flex-col gap-1">
              {WORKSPACE_NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    tabIndex={sidebarOpen ? 0 : -1}
                    className={`relative flex items-center gap-2.5 px-4 py-2 rounded text-[14px] leading-[20px] transition-colors ${
                      active
                        ? "text-on-surface font-bold"
                        : "text-on-surface-variant font-medium hover:bg-surface-container/60 hover:text-on-surface"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="desktop-nav-active"
                        transition={MOTION_TRANSITIONS.scheduleShift}
                        className="absolute inset-0 rounded bg-surface-container -z-10"
                      />
                    )}
                    <NavIcon id={item.id} active={active} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-col gap-4">
            <SidebarWeeklySummary
              summary={summary}
              tabIndex={sidebarOpen ? 0 : -1}
            />

            <div className="pt-4 border-t border-outline-variant flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] leading-[18px] font-medium text-on-surface-variant">
                  This week
                </span>
                <span className="text-[13px] leading-[18px] font-medium text-on-surface">
                  Field Notebook
                </span>
              </div>
                <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={MOTION_TRANSITIONS.stateChange}
                onClick={handleSignOut}
                disabled={signingOut}
                tabIndex={sidebarOpen ? 0 : -1}
                className="mt-1 inline-flex items-center gap-2 text-[13px] font-medium text-on-surface-variant hover:text-on-surface py-1 rounded text-left"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span>{signingOut ? "Signing out…" : "Sign out"}</span>
              </motion.button>
            </div>
          </div>
        </div>
      </motion.aside>

      {/* Mobile Top Bar (< 1024px) */}
      <header className="lg:hidden px-4 py-2 border-b border-outline-variant flex items-center justify-between bg-surface">
        <div className="flex items-center gap-2">
          <motion.button
            ref={mobileMenuTriggerRef}
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={MOTION_TRANSITIONS.stateChange}
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation drawer"
            aria-expanded={drawerOpen}
            className="inline-flex items-center justify-center w-11 h-11 rounded text-on-surface hover:bg-surface-container"
          >
            <Menu className="size-5" aria-hidden="true" />
          </motion.button>
          <Link
            href="/"
            className="font-display text-[26px] leading-[32px] text-on-surface"
          >
            Dockstation
          </Link>
        </div>
        <span className="text-[13px] leading-[18px] font-medium text-on-surface-variant tabular-nums">
          {dateLabel}
        </span>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex" role="dialog" aria-modal="true" aria-label="Navigation drawer">
            <motion.nav
              initial={{ x: -256 }}
              animate={{ x: 0 }}
              exit={{ x: -256 }}
              transition={MOTION_TRANSITIONS.surfaceEnter}
              aria-label="Mobile drawer navigation"
              className="w-64 min-h-dvh bg-surface border-r border-outline-variant p-6 flex flex-col justify-between z-10"
            >
              <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between">
                  <span className="font-display text-[26px] leading-[32px] text-on-surface">
                    Dockstation
                  </span>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={MOTION_TRANSITIONS.stateChange}
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Close navigation drawer"
                    className="w-11 h-11 inline-flex items-center justify-center rounded text-on-surface hover:bg-surface-container"
                  >
                    <X className="size-5" aria-hidden="true" />
                  </motion.button>
                </div>

                <div className="flex flex-col gap-1">
                  {WORKSPACE_NAV_ITEMS.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setDrawerOpen(false)}
                        className={`px-4 py-2 rounded min-h-[44px] flex items-center gap-2.5 text-[14px] ${
                          active
                            ? "bg-surface-container text-on-surface font-bold"
                            : "text-on-surface-variant font-medium hover:bg-surface-container/60"
                        }`}
                      >
                        <NavIcon id={item.id} active={active} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-4 border-t border-outline-variant">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/art/surveyor-theodolite.svg"
                  alt="Surveyor theodolite field sketch"
                  width={220}
                  height={170}
                  className="w-full h-24 object-contain"
                />
                  <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    void handleSignOut();
                  }}
                  disabled={signingOut}
                  className="min-h-[44px] inline-flex items-center gap-2 px-2 text-[14px] font-medium text-on-surface-variant hover:text-on-surface text-left"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span>{signingOut ? "Signing out…" : "Sign out"}</span>
                </button>
              </div>
            </motion.nav>

            <motion.button
              type="button"
              aria-label="Close navigation backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={MOTION_TRANSITIONS.surfaceEnter}
              onClick={() => setDrawerOpen(false)}
              className="flex-1 bg-on-surface/20 cursor-default"
            />
          </div>
        )}
      </AnimatePresence>

      {/* Main Notebook Canvas */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Top Utility Strip */}
        <header className="hidden lg:flex px-8 py-4 border-b border-outline-variant items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {!sidebarOpen && (
              <motion.button
                ref={desktopMenuTriggerRef}
                type="button"
                whileTap={{ scale: 0.96 }}
                transition={MOTION_TRANSITIONS.stateChange}
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-on-surface hover:bg-surface-container transition-colors text-[13px] font-medium"
              >
                <Menu className="size-4" aria-hidden="true" />
                <span>Menu</span>
              </motion.button>
            )}
            <span className="text-[13px] leading-[18px] font-medium text-on-surface-variant tabular-nums">
              {dateLabel}
            </span>
          </div>
          {pathname !== "/" && <Link
            href="/hagen"
            className="text-[13px] leading-[18px] font-medium text-on-surface underline decoration-outline-variant underline-offset-4 hover:decoration-primary"
          >
            Ask Hagen about your week
          </Link>}
        </header>

        {pathname === "/hagen" ? (
          <main className="flex min-w-0 flex-1 flex-col">{children}</main>
        ) : (
          <main className="flex-1 max-w-6xl w-full mx-auto px-4 lg:px-8 pt-6 lg:pt-8 pb-12 flex flex-col gap-6">
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={MOTION_TRANSITIONS.surfaceEnter}
              className="flex flex-col gap-6"
            >
              {children}
            </motion.div>
          </main>
        )}
      </div>
    </div>
  );
}
