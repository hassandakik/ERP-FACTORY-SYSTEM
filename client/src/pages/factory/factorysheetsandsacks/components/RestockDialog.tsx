/**
 * RestockDialog — extracted from FactorySheetsAndSacks.tsx during the Phase 4
 * god-file split; the restock mode of StockMovementDialog (FormDialog).
 */
import type { SheetsAndSacksItem } from "../types";
import { StockMovementDialog } from "./StockMovementDialog";

export function RestockDialog(props: { open: boolean; onClose: () => void; item: SheetsAndSacksItem }) {
  return <StockMovementDialog mode="restock" {...props} />;
}
