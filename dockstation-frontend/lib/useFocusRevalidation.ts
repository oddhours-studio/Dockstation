"use client";

import { useEffect, useRef } from "react";

/**
 * Revalidates data silently when the browser window regains focus or
 * the document transitions back to visible (cross-device synchronization).
 */
export function useFocusRevalidation(onRevalidate: () => void, enabled = true) {
  const callbackRef = useRef(onRevalidate);

  useEffect(() => {
    callbackRef.current = onRevalidate;
  }, [onRevalidate]);

  useEffect(() => {
    if (!enabled) return;

    function handleFocus() {
      callbackRef.current();
    }

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        callbackRef.current();
      }
    }

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled]);
}
