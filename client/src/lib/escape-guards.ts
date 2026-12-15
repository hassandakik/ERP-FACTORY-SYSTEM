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
  for (const check of edits) if (check()) return true;
  if (document.querySelector('#main-content [data-dirty="true"]')) return true;
  return window.__escBackGuard?.() === true;
}

export const REQUEST_LEAVE = "workspace:request-leave";
