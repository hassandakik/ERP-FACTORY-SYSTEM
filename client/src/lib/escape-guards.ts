type Check = () => boolean;
const edits = new Set<Check>();

/** Registration follows React layout effects. A hidden Activity releases its checks. */
export function registerEditCheck(check: Check) {
  edits.add(check);
  return () => {
    edits.delete(check);
  };
}

export function hasUnsavedEdits(): boolean {
  for (const check of edits) {
    try {
      if (check()) return true;
    } catch {
      // Fail closed: a broken editor guard must never silently permit data loss.
      return true;
    }
  }
  if (typeof document !== "undefined" && document.querySelector('#main-content [data-dirty="true"]')) return true;
  if (typeof window !== "undefined") {
    try {
      return window.__escBackGuard?.() === true;
    } catch {
      return true;
    }
  }
  return false;
}

export const REQUEST_LEAVE = "workspace:request-leave";
