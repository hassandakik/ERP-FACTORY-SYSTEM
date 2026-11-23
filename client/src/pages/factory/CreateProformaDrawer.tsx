import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Save, Loader2 } from "lucide-react";
import { useCreateProformaDrawerModel } from "./CreateProformaDrawerModel";
import { CreateProformaDrawerSection1 } from "./CreateProformaDrawerSection1";
import { CreateProformaDrawerSection2 } from "./CreateProformaDrawerSection2";

const DRAFT_KEY = "create-proforma-draft-v2";

interface ArticleRow {
  articleCode: string;
  displayName: string;
  onHand: number;
  reservedNotYetLoaded: number;
  inLoading: number;
  freeToPromise: number;
}

export interface FactoryCustomer {
  id: number;
  legalName: string;
}

export interface BaleProduct {
  id: number;
  code: string;
  articleCode: string | null;
  weightPerBaleKg: string | null;
  sellingPrice: string | null;
  productionPrice: string | null;
}

export interface Props {
  open: boolean;
  onClose: () => void;
  articleRows: ArticleRow[];
  onSuccess: () => void;
}

export interface Draft {
  customerId: string;
  proformaName: string;
  destination: string;
  isActive: boolean;
  quantities: Record<string, string>;
  sellingPrices: Record<string, string>;
  productionPrices: Record<string, string>;
  savedAt: number;
}

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function saveDraft(d: Draft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, savedAt: Date.now() }));
  } catch {
    // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
  }
}
export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
  }
}

export default function CreateProformaDrawer({ open, onClose, articleRows, onSuccess }: Props) {
  const m = useCreateProformaDrawerModel({ open, onClose, articleRows, onSuccess });

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent
        className="max-w-[98vw] w-[98vw] h-[85dvh] sm:h-[96dvh] flex flex-col p-0 gap-0"
        data-testid="dialog-create-proforma"
      >
        <DialogHeader className="px-5 py-4 border-b shrink-0">
          <DialogTitle className="text-base">Create Proforma from Stock Allocation</DialogTitle>
        </DialogHeader>

        {/* Top fields row */}
        <CreateProformaDrawerSection1 m={m} />

        {m.errors.lines && (
          <div className="px-5 py-2 bg-destructive/10 border-b shrink-0">
            <p className="text-xs text-destructive">{m.errors.lines}</p>
          </div>
        )}

        {/* Table */}
        <CreateProformaDrawerSection2 m={m} />

        {/* Footer */}
        <div className="px-5 py-3 border-t bg-muted/30 shrink-0 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
            <span>
              <span className="font-semibold text-foreground">{m.filledLines}</span> line
              {m.filledLines !== 1 ? "s" : ""}
            </span>
            <span>
              <span className="font-semibold text-foreground">{m.totalQty}</span> total bales
            </span>
            {m.totalKg > 0 && (
              <span>
                <span className="font-semibold text-foreground">
                  {m.totalKg.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                </span>{" "}
                kg
              </span>
            )}
            {m.warningCount > 0 && (
              <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3 w-3" />
                {m.warningCount} over Free to Promise
              </span>
            )}
            <span className="text-[11px] text-muted-foreground/60">Ctrl/⌘+S to save</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="default" onClick={onClose} data-testid="button-cancel-proforma">
              Cancel
            </Button>
            <Button
              size="default"
              onClick={m.handleSubmit}
              disabled={m.createMutation.isPending}
              data-testid="button-create-proforma-submit"
            >
              {m.createMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Creating…
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Create Proforma
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
