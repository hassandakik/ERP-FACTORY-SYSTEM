import { useState, useEffect } from "react";

/** The value once it has stayed unchanged for the delay, and a setter that skips the wait (to clear at once). */
export function useDebouncedState<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [value, delay]);
  return [debounced, setDebounced] as const;
}

/** Canonical debounce hook. In both legacy naming styles it keeps the previous
 * value until the latest input has remained unchanged for the delay. */
export function useDebounce<T>(value: T, delay = 300): T {
  return useDebouncedState(value, delay)[0];
}
