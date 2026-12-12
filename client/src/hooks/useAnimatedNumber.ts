import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

/**
 * Smoothly counts from the previous value to `target` (ease-out, ~0.6s), so report numbers
 * visibly change instead of jumping. Returns null while `target` is null.
 */
export function useAnimatedNumber(target: number | null, durationMs = 600): number | null {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target ?? 0);

  useEffect(() => {
    if (target === null || prefersReducedMotion()) {
      setValue(target);
      if (target !== null) fromRef.current = target;
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min((now - start) / durationMs, 1);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      const current = from + (target - from) * eased;
      setValue(current);
      fromRef.current = current;
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return value;
}
