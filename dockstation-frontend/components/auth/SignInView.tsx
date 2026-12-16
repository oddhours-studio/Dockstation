"use client";

import { motion } from "framer-motion";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, getAuthStatus } from "@/lib/api";
import { MOTION_TRANSITIONS } from "@/lib/motion";
import { SignedOutShell } from "@/components/shell/SignedOutShell";
import { useAuth } from "./AuthProvider";

export function SignInView({
  initialNotice,
}: {
  initialNotice?: string | null;
}) {
  const { signIn, setupPassword } = useAuth();
  const [provisioned, setProvisioned] = useState<boolean | null>(null);
  const [minPasswordLength, setMinPasswordLength] = useState(12);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(initialNotice ?? null);

  useEffect(() => {
    let active = true;
    getAuthStatus()
      .then((res) => {
        if (!active) return;
        setProvisioned(res.provisioned);
        setMinPasswordLength(res.minPasswordLength);
      })
      .catch(() => {
        if (!active) return;
        setProvisioned(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!password || pending) return;

    if (provisioned === false) {
      if (password.length < minPasswordLength) {
        setError(
          `Password must be at least ${minPasswordLength} characters long.`,
        );
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setPending(true);
    setError(null);

    try {
      if (provisioned === false) {
        await setupPassword(password);
      } else {
        await signIn(password);
      }
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "unauthorized") {
          setError("Incorrect password or installation is locked.");
        } else if (err.code === "throttled") {
          setError("Too many sign-in attempts. Wait a minute and try again.");
        } else if (err.code === "backend_unavailable") {
          setError(
            "Dockstation backend is unavailable. Start NestJS and try again.",
          );
        } else {
          setError(err.message);
        }
      } else {
        setError("Unable to sign in right now.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <SignedOutShell>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[32px] leading-[36px] tracking-[-0.015em] text-balance text-on-surface">
            {provisioned === false
              ? "Set up your notebook"
              : "Open your notebook"}
          </h1>
          <p className="font-sans text-[15px] leading-6 text-on-surface-variant">
            {provisioned === false
              ? `Create an owner password (at least ${minPasswordLength} characters) to secure your Dockstation portal.`
              : "Enter your owner password to unlock Dockstation."}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="owner-password"
            className="text-[13px] leading-[18px] font-medium text-on-surface"
          >
            {provisioned === false ? "Create owner password" : "Owner password"}
          </label>
          <input
            id="owner-password"
            name="password"
            type="password"
            autoComplete={
              provisioned === false ? "new-password" : "current-password"
            }
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={pending || provisioned === null}
            className="min-h-[48px] w-full rounded border border-outline-variant bg-surface px-3.5 py-2.5 text-[16px] text-on-surface placeholder:text-on-surface-variant/60"
            placeholder="••••••••••••"
          />
        </div>

        {provisioned === false && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="confirm-owner-password"
              className="text-[13px] leading-[18px] font-medium text-on-surface"
            >
              Confirm password
            </label>
            <input
              id="confirm-owner-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={pending}
              className="min-h-[48px] w-full rounded border border-outline-variant bg-surface px-3.5 py-2.5 text-[16px] text-on-surface placeholder:text-on-surface-variant/60"
              placeholder="••••••••••••"
            />
          </div>
        )}

        <div aria-live="polite" className="min-h-[20px]">
          {error && (
            <p
              role="alert"
              className="text-[13px] leading-[18px] font-medium text-error bg-surface-container rounded px-3 py-2"
            >
              {error}
            </p>
          )}
        </div>

        <motion.button
          type="submit"
          disabled={
            pending ||
            provisioned === null ||
            !password ||
            (provisioned === false && !confirmPassword)
          }
          whileTap={{ scale: 0.98 }}
          transition={MOTION_TRANSITIONS.stateChange}
          className="min-h-[48px] w-full rounded bg-primary text-on-primary text-[14px] font-bold disabled:opacity-50 cursor-pointer"
        >
          {pending
            ? provisioned === false
              ? "Creating password..."
              : "Unlocking..."
            : provisioned === false
              ? "Create Password & Enter"
              : "Unlock"}
        </motion.button>
      </form>
    </SignedOutShell>
  );
}
