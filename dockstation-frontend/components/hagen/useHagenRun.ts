"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getHagenRun, type HagenRunStatusResponse } from "@/lib/api";

export const HAGEN_STORAGE_KEY = "dockstation.activeHagenRunId";
export const TERMINAL_STATUSES = new Set(["completed", "cancelled", "failed"]);

export function useHagenRun(
  initialId: () => string | null,
  onUnauthorized?: () => void,
  onError?: (message: string) => void,
) {
  const [activeRunId, setActiveRunId] = useState(initialId);
  const [runState, setRunState] = useState<HagenRunStatusResponse | null>(null);
  const active = useRef(activeRunId);
  const generation = useRef(0);
  const latestRead = useRef(0);
  const callbacks = useRef({ onUnauthorized, onError });

  useEffect(() => {
    callbacks.current = { onUnauthorized, onError };
  }, [onUnauthorized, onError]);

  const epoch = useCallback(() => generation.current, []);

  const reset = useCallback(() => {
    generation.current++;
    active.current = null;
    window.localStorage.removeItem(HAGEN_STORAGE_KEY);
    setActiveRunId(null);
    setRunState(null);
  }, []);

  const accept = useCallback((response: HagenRunStatusResponse, expectedEpoch: number) => {
    if (generation.current !== expectedEpoch) return false;
    generation.current++;
    active.current = response.run.id;
    setActiveRunId(response.run.id);
    window.localStorage.setItem(HAGEN_STORAGE_KEY, response.run.id);
    setRunState(response);
    return true;
  }, []);

  const refresh = useCallback(async (runId: string, signal?: AbortSignal) => {
    const started = generation.current;
    const read = ++latestRead.current;
    const isCurrent = () =>
      !signal?.aborted && started === generation.current &&
      read === latestRead.current && active.current === runId;
    try {
      const response = await getHagenRun(runId, signal);
      if (!isCurrent()) return null;
      callbacks.current.onError?.("");
      setRunState(response);
      return response;
    } catch (error) {
      if (!isCurrent()) return null;
      if (error instanceof ApiError && error.status === 404) {
        reset();
      } else if (error instanceof ApiError && error.code === "unauthorized") {
        callbacks.current.onUnauthorized?.();
      } else {
        callbacks.current.onError?.(error instanceof Error ? error.message : "Unable to load Hagen’s run.");
      }
      return null;
    }
  }, [reset]);

  const status = runState?.run.id === activeRunId ? runState.run.status : undefined;
  const shouldPoll = status !== "paused_credential" && (!status || !TERMINAL_STATUSES.has(status));
  useEffect(() => {
    if (!activeRunId || !shouldPoll) return;
    const runId = activeRunId;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      const response = await refresh(runId, controller.signal);
      if (controller.signal.aborted || active.current !== runId) return;
      const run = response?.run;
      if (run && (TERMINAL_STATUSES.has(run.status) || run.status === "paused_credential")) return;
      const retryDelay = run?.status === "retry_wait" && run.nextRetryAt
        ? new Date(run.nextRetryAt).getTime() - Date.now() + 250
        : 1500;
      timer = setTimeout(() => void poll(), Math.max(1200, Math.min(30000, retryDelay)));
    }

    void poll();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [activeRunId, shouldPoll, refresh]);

  return { activeRunId, runState, accept, refresh, epoch, reset };
}
