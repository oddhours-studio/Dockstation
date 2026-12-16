"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function CeSubnav() {
  const pathname = usePathname();
  const isChaptersTab = pathname.startsWith("/ce/chapters");

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-outline-variant">
      <div
        className="flex items-center gap-2"
        role="tablist"
        aria-label="Study plan views"
      >
        <Link
          href="/ce"
          role="tab"
          aria-selected={!isChaptersTab}
          className={`px-3.5 py-2 rounded text-[13px] font-medium transition-colors ${
            !isChaptersTab
              ? "bg-surface-container text-on-surface"
              : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container/60"
          }`}
        >
          Overview
        </Link>
        <Link
          href="/ce/chapters"
          role="tab"
          aria-selected={isChaptersTab}
          className={`px-3.5 py-2 rounded text-[13px] font-medium transition-colors ${
            isChaptersTab
              ? "bg-surface-container text-on-surface"
              : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container/60"
          }`}
        >
          Chapters &amp; Revision
        </Link>
      </div>
      <Link
        href="/calendar"
        className="text-[12px] font-medium text-on-surface-variant underline decoration-outline-variant underline-offset-4 hover:text-on-surface"
      >
        View Calendar
      </Link>
    </div>
  );
}
