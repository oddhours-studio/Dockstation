"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { MOTION_TRANSITIONS } from "@/lib/motion";

export function SignedOutShell({ children }: { children: ReactNode }) {
  return (
    <div className="h-dvh w-full overflow-hidden bg-surface text-on-surface grid grid-cols-1 md:grid-cols-2">
      {/* Left 50vw: Brand + Form */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={MOTION_TRANSITIONS.surfaceEnter}
        className="flex h-full flex-col justify-between px-6 py-6 sm:px-12 sm:py-8"
      >
        <header className="flex w-full max-w-[380px] mx-auto items-center justify-between">
          <span className="font-display text-[26px] leading-[32px] text-on-surface">
            Dockstation
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-on-surface-variant">
            Field Notebook
          </span>
        </header>

        <main className="my-auto w-full max-w-[380px] mx-auto">
          {children}
        </main>

        <footer className="w-full max-w-[380px] mx-auto font-sans text-[12px] text-on-surface-variant">
          Single-owner installation · Asia/Kolkata dates
        </footer>
      </motion.div>

      {/* Right 50vw: Full-height Lighthouse Art */}
      <div className="hidden md:block h-full w-full p-3">
        <div className="ds-photo-grade h-full w-full overflow-hidden rounded-[16px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/art/lighthouse-login.jpg"
            alt="Solitary lighthouse under a starry midnight sky"
            className="h-full w-full object-cover object-center"
          />
        </div>
      </div>
    </div>
  );
}
