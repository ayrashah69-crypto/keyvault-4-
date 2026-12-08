import { useEffect, useState } from "react";
import { useReducedMotion as useFramerReducedMotion } from "framer-motion";

/**
 * Hydration-safe wrapper around framer-motion's `useReducedMotion`.
 * Returns `false` during SSR and initial client hydration so rendered markup matches,
 * then applies the user's `prefers-reduced-motion` setting after mount.
 */
export function useReducedMotion(): boolean {
  const prefersReduced = useFramerReducedMotion();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return mounted ? Boolean(prefersReduced) : false;
}
