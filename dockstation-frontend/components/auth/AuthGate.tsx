"use client";

import type { ReactNode } from "react";
import { SignedOutShell } from "@/components/shell/SignedOutShell";
import { useAuth } from "./AuthProvider";
import { SignInView } from "./SignInView";

export function AuthGate({ children }: { children: ReactNode }) {
  const { status, refreshSession } = useAuth();

  if (status === "loading") {
    return (
      <SignedOutShell>
        <p className="text-[14px] text-on-surface-variant text-center">
          Checking session…
        </p>
      </SignedOutShell>
    );
  }

  if (status === "backend_unavailable") {
    return (
      <SignedOutShell>
        <div className="flex flex-col gap-4">
          <h1 className="font-display text-[32px] leading-[36px] text-on-surface">
            Backend unavailable
          </h1>
          <p className="text-[14px] leading-[20px] text-on-surface-variant">
            Could not reach the Dockstation backend. Check that PostgreSQL and
            NestJS are running, then retry.
          </p>
          <button
            type="button"
            onClick={() => void refreshSession()}
            className="min-h-[48px] w-full rounded bg-primary text-on-primary text-[14px] font-bold"
          >
            Retry connection
          </button>
        </div>
      </SignedOutShell>
    );
  }

  if (status === "expired") {
    return (
      <SignInView initialNotice="Your session expired. Sign in again to continue." />
    );
  }

  if (status !== "authenticated") {
    return <SignInView />;
  }

  return <>{children}</>;
}
