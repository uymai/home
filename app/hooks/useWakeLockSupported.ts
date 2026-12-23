import { useHydrated } from './useHydrated';

/** Whether the browser can keep the screen on. */
export function useWakeLockSupported(): boolean {
  return useHydrated() && Boolean((navigator as Navigator & { wakeLock?: { request?: unknown } }).wakeLock?.request);
}
