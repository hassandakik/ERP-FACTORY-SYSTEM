import { useEffect, useRef } from "react";

/**
 * Runs `effect` after a render in which any watched value changed, but never on
 * mount. Use it for "reset X when Y changes" logic so state restored for a
 * history visit is not wiped by the reset firing on the first render.
 * The latest `effect` closure is always used, so setters need not be listed.
 */
export function useUpdateEffect(effect: () => void, watched: readonly unknown[]): void {
  const effectRef = useRef(effect);
  const previousRef = useRef<readonly unknown[] | null>(null);
  useEffect(() => {
    effectRef.current = effect;
  });
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = watched;
    if (!previous) return;
    const changed = watched.length !== previous.length || watched.some((value, i) => !Object.is(value, previous[i]));
    if (changed) effectRef.current();
  });
}
