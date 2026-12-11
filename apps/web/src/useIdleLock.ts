import { useEffect } from 'react';

/** Lock a shared device after `seconds` without touch, key or pointer input (Section 12). */
export function useIdleLock(active: boolean, seconds: number, onLock: () => void) {
  useEffect(() => {
    if (!active) return;
    let timer = window.setTimeout(onLock, seconds * 1000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onLock, seconds * 1000);
    };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [active, seconds, onLock]);
}
