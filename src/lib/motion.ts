// Reduced motion (WCAG 2.3.3). CSS animations and transitions are switched
// off for "Reduce motion" in index.css; these cover the motion started from
// script: smooth scrolling, chart draw-in animations and the 3D baby view.

export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** 'smooth' normally, 'auto' (a jump) when she asked her phone to reduce motion. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}
