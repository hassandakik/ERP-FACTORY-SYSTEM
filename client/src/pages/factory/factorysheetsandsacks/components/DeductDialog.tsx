/**
 * DeductDialog — extracted from FactorySheetsAndSacks.tsx during the Phase 4
 * god-file split; the deduct mode of StockMovementDialog (FormDialog).
 */
import type { SheetsAndSacksItem } from "../types";
import { StockMovementDialog } from "./StockMovementDialog";

export function DeductDialog(props: { open: boolean; onClose: () => void; item: SheetsAndSacksItem }) {
  return <StockMovementDialog mode="deduct" {...props} />;
}
