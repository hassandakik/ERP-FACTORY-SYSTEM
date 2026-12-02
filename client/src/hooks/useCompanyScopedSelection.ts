import { useCallback, useState } from "react";

/**
 * A selection that belongs to the company it was made in. Read under another
 * company it is empty from the very first render after the switch, so no
 * request can go out for the old company's record before an effect resets it.
 */
export function useCompanyScopedSelection(
  companyId: number | null | undefined,
  empty = ""
): [string, (value: string) => void] {
  const [selection, setSelection] = useState<{ companyId: number | null | undefined; value: string }>({
    companyId,
    value: empty,
  });
  const select = useCallback((value: string) => setSelection({ companyId, value }), [companyId]);
  return [selection.companyId === companyId ? selection.value : empty, select];
}
