"use client";

import { useSyncExternalStore } from "react";
import { getNetworkSnapshot, getServerNetworkSnapshot, subscribeNetwork } from "@/lib/privacy/network-guard";

export function useNetworkLog() {
  return useSyncExternalStore(subscribeNetwork, getNetworkSnapshot, getServerNetworkSnapshot);
}

/** Derived privacy status used by the persistent indicator. */
export function usePrivacyStatus() {
  const { events, installed } = useNetworkLog();
  const crossOrigin = events.filter((e) => !e.sameOrigin);
  const blocked = events.filter((e) => e.blocked);
  return {
    installed,
    events,
    crossOrigin,
    blocked,
    ok: installed && crossOrigin.length === 0 && blocked.length === 0,
  };
}
