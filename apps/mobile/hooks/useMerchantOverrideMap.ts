import { useEffect, useSyncExternalStore } from 'react';

import { getMerchantOverrides } from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { buildMerchantOverrideByNormalizedName } from '@/lib/merchantLogo';
import type { MerchantOverride } from '@/types';

/**
 * The user's merchant logos / icons, shared by every screen and kept in memory:
 * a row or a detail reads them synchronously (no old icon flashing first) and
 * they follow any save (dataEvents).
 */
let cachedMap: ReadonlyMap<string, MerchantOverride> = new Map();
let loaded = false;
const listeners = new Set<() => void>();
let loading = false;
let reloadAfter = false;

async function refreshMerchantOverrides(): Promise<void> {
  if (loading) {
    // A save happened during the read: read again once it ends.
    reloadAfter = true;
    return;
  }
  loading = true;
  try {
    const overrides = await getMerchantOverrides();
    cachedMap = buildMerchantOverrideByNormalizedName(overrides);
    loaded = true;
    listeners.forEach((listener) => listener());
  } finally {
    loading = false;
    if (reloadAfter) {
      reloadAfter = false;
      void refreshMerchantOverrides();
    }
  }
}

let subscribedToDataEvents = false;

function ensureDataEventsSubscription() {
  if (subscribedToDataEvents) return;
  subscribedToDataEvents = true;
  dataEvents.subscribe(() => {
    void refreshMerchantOverrides();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ensureDataEventsSubscription();
  if (!loaded && !loading) void refreshMerchantOverrides();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return cachedMap;
}

/** Normalized merchant name → saved override (hidden ones left out). */
export function useMerchantOverrideMap(): ReadonlyMap<string, MerchantOverride> {
  useEffect(() => {
    ensureDataEventsSubscription();
  }, []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Reads the overrides again now (after a save that did not emit). */
export function reloadMerchantOverrides(): Promise<void> {
  return refreshMerchantOverrides();
}
