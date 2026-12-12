import { flushSync } from 'react-dom';

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Runs a React state update inside a View Transition, so the change crossfades smoothly
 * (used for logging in/out). Falls back to a plain update where it isn't supported.
 */
export function withViewTransition(update: () => void): void {
  if (!document.startViewTransition || prefersReducedMotion()) {
    update();
    return;
  }
  document.startViewTransition(() => flushSync(update));
}

/** Inline style that delays an element's entrance animation, for staggered lists. */
export const stagger = (index: number, stepMs = 50, maxMs = 400) => ({
  animationDelay: `${Math.min(index * stepMs, maxMs)}ms`,
});
