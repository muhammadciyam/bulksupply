"use client";

import { useSyncExternalStore } from "react";

// One shared clock for every countdown on the page: a single timer ticks once a
// second while anything is listening, so all countdowns stay in step.
let now = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const getSnapshot = () => now;
// The server (and the first client render that hydrates it) must use the real
// current time, not the moment this module was first loaded: a long-running
// server would otherwise show ended deals as live. Rounded to the minute so
// repeated calls within one render agree and the hydrating browser matches.
const getServerSnapshot = () => Math.floor(Date.now() / 60000) * 60000;
const noSubscribe = () => () => {};

// The current time in ms, updated every second. Text that shows it should carry
// suppressHydrationWarning, as the server rendered it a moment earlier.
// Pass enabled=false (e.g. a card without a deal) to skip the per-second re-render.
export function useNow(enabled = true): number {
  return useSyncExternalStore(enabled ? subscribe : noSubscribe, getSnapshot, getServerSnapshot);
}
