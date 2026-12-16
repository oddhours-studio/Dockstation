import type { Transition } from "framer-motion";

/**
 * Single centralized motion settings matching dockstation_design_system.md:
 * - 120ms state changes
 * - 220ms surface enter / drawer
 * - 260ms schedule / sidebar shift
 */
export const MOTION_DURATIONS = {
  stateChange: 0.12,
  surfaceEnter: 0.22,
  scheduleShift: 0.26,
} as const;

export const MOTION_EASE = [0.2, 0, 0, 1] as const;

export const MOTION_TRANSITIONS: Record<
  "stateChange" | "surfaceEnter" | "scheduleShift",
  Transition
> = {
  stateChange: {
    duration: MOTION_DURATIONS.stateChange,
    ease: "easeOut",
  },
  surfaceEnter: {
    duration: MOTION_DURATIONS.surfaceEnter,
    ease: MOTION_EASE,
  },
  scheduleShift: {
    duration: MOTION_DURATIONS.scheduleShift,
    ease: MOTION_EASE,
  },
};
