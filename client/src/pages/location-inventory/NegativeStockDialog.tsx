import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { searchAny } from "@shared/searchNormalization";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { SearchField } from "@/components/ui/search-field";
import { AlertCircle } from "lucide-react";
import { useLocationInventoryView } from "./useLocationBrowseState";
import type { LocationDirectory } from "./locationInventoryFeatureTypes";

export interface NegativeStockDialogProps {
  /** Shown from the overview only (never over an open location). */
  open: boolean;
  onClose: () => void;
  negativeStock: Pick<LocationDirectory["negativeStock"], "rows" | "loading">;
}

/** Negative stock across all locations; owns its search term (kept for the history visit). */
export function NegativeStockDialog({ open, onClose, negativeStock }: NegativeStockDialogProps) {
  const [searchTerm, setSearchTerm] = useLocationInventoryView("negativeSearchTerm", "");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertCircle className="h-5 w-5" /> Negative Stock — All Locations
          </DialogTitle>
        </DialogHeader>
        <SearchField
          placeholder="Search by item or location..."
          wrapperClassName="shrink-0"
          value={searchTerm}
          onValueChange={setSearchTerm}
          data-testid="input-negative-stock-search"
        />
        <div className="flex-1 overflow-auto min-h-0">
          {negativeStock.loading ? (
            <LoadingState className="rounded-none border-0 p-4" />
          ) : negativeStock.rows.length === 0 ? (
            <EmptyState title="No negative stock found." className="rounded-none border-0 p-4" />
          ) : (
            <MobileCardsTable className="w-full text-sm">
              <thead className="sticky top-0 bg-background border-b">
                <tr>
                  <th className="text-start py-2 px-3 font-semibold">Item</th>
                  <th className="text-end py-2 px-3 font-semibold">Qty</th>
                  <th className="text-start py-2 px-3 font-semibold">Location</th>
                </tr>
              </thead>
              <tbody>
                {negativeStock.rows
                  .filter((item) => {
                    if (!searchTerm) return true;
                    return searchAny(searchTerm, item.name, item.code, item.locationName);
                  })
                  .map((item) => (
                    <tr
                      key={`${item.stockItemId}-${item.locationId}`}
                      className="border-b border-muted/30 hover:bg-muted/20"
                    >
                      <td className="py-2 px-3 font-medium">
                        <div>{item.name}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">{item.code}</div>
                      </td>
                      <td className="py-2 px-3 text-end font-bold text-destructive">
                        {parseFloat(item.quantity).toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-muted-foreground">{item.locationName}</td>
                    </tr>
                  ))}
              </tbody>
            </MobileCardsTable>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
