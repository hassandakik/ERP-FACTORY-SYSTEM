import { useEffect, useRef } from "react";
import { statementTarget } from "@/lib/netPositionNavigation";

// Resolve only against the active company's authorized directory. A refetch
// must not reopen a statement after the user has dismissed it.
export function usePositionStatement<T extends { id: number }>(
  companyId: number | undefined,
  rows: readonly T[],
  open: (row: T) => void
) {
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    const id = statementTarget(window.location.search, companyId);
    if (!id) return;
    const row = rows.find((item) => item.id === id);
    if (!row) return;
    opened.current = true;
    open(row);
  }, [companyId, rows, open]);
}
