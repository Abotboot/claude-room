/**
 * The system's "reduce motion" setting, read fresh each time (it can change while the page is
 * open). False where matchMedia is missing (tests, old browsers).
 */
export function prefersReducedMotion(): boolean {
  try {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

/** Smooth scrolling, unless the system asks for less motion. */
export const scrollBehavior = (): ScrollBehavior => (prefersReducedMotion() ? 'auto' : 'smooth');
