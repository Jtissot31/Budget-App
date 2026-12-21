/**
 * While a swipe-back is finishing, the page has already slid off screen: its native pop
 * must not animate again. The root Stack reads this flag and pops it with no animation.
 */
import { useSyncExternalStore } from 'react';

let instantPop = false;
const listeners = new Set<() => void>();

export function setInstantPop(value: boolean) {
  if (instantPop === value) return;
  instantPop = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstantPop(): boolean {
  return useSyncExternalStore(subscribe, () => instantPop, () => false);
}
