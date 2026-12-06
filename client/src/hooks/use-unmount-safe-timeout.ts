import { useCallback, useEffect, useRef } from "react";

/** setTimeout whose pending callbacks are cancelled when the component unmounts. */
export function useUnmountSafeTimeout() {
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  return useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
}
