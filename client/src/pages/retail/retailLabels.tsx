import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { planRetailReceiptLabelJob } from "./retailSupplierReceiptLabels";
import {
  useRetailLabelPrinter,
  type RetailLabelLayout,
  type RetailLabelData,
  type RetailLabelRequestItem,
} from "./retailLabelsParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
export {
  RETAIL_LABEL_LAYOUTS,
  loadBarcodeSvg,
  RetailLabelSheet,
  useRetailLabelPrinter,
  type RetailLabelLayout,
  type RetailLabelData,
  type RetailLabelRequestItem,
} from "./retailLabelsParts";

// Retail printers use one standard roll size. Keep the other renderers/API layouts
// available for historical jobs, but do not let a saved browser preference override this.
const RETAIL_PRINT_LAYOUT: RetailLabelLayout = "thermal-58x40";

export function RetailLabelPrintDialog({
  open,
  onOpenChange,
  items,
  purpose = "standard",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: RetailLabelRequestItem[];
  purpose?: "standard" | "supplier-receipt";
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { toast } = useToast();
  const { print, portal, printing, ready, error: printError, printPrepared, cancelPrepared } = useRetailLabelPrinter();
  const receiptMode = purpose === "supplier-receipt";
  const [copies, setCopies] = useState<Record<number, number>>({});
  const [remaining, setRemaining] = useState<Record<number, number>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (receiptMode) {
      setRemaining(Object.fromEntries(items.map((item) => [item.variantId, item.receivedQuantity ?? 0])));
      setSelected(new Set(items.map((item) => item.variantId)));
    } else {
      setCopies(Object.fromEntries(items.map((item) => [item.variantId, 1])));
    }
  }, [open, items, receiptMode]);

  const receiptJob = receiptMode ? planRetailReceiptLabelJob(items, remaining, selected) : [];
  const standardRemaining = Object.fromEntries(items.map((item) => [item.variantId, copies[item.variantId] ?? 1]));
  const standardPending = Object.values(standardRemaining).reduce((sum, value) => sum + value, 0);
  const standardJob = receiptMode
    ? []
    : planRetailReceiptLabelJob(items, standardRemaining, new Set(items.map((item) => item.variantId)));
  const requestedItems = receiptMode ? receiptJob : standardJob;
  const receiptPending = receiptMode ? items.reduce((sum, item) => sum + (remaining[item.variantId] ?? 0), 0) : 0;
  const selectedPending = receiptMode
    ? items.reduce((sum, item) => sum + (selected.has(item.variantId) ? (remaining[item.variantId] ?? 0) : 0), 0)
    : 0;
  const totalLabels = requestedItems.reduce((sum, item) => sum + item.copies, 0);

  const submit = async () => {
    if (busy || printing) return;
    setBusy(true);
    try {
      if (!requestedItems.length) throw new Error("Select one or more variants with labels remaining");
      const response = await apiRequest("POST", "/api/retail/labels", {
        layout: RETAIL_PRINT_LAYOUT,
        includeBarcodeSvg: true,
        items: requestedItems,
      });
      const body = (await response.json()) as { labels: RetailLabelData[] };
      if (
        !Array.isArray(body.labels) ||
        body.labels.length !== requestedItems.length ||
        requestedItems.some(
          (item, index) =>
            body.labels[index]?.variantId !== item.variantId || body.labels[index]?.copies !== item.copies
        )
      ) {
        throw new Error("The server returned an incomplete barcode print job");
      }
      await print(body.labels, RETAIL_PRINT_LAYOUT, () => {
        // The browser reports the end of its print dialog, not physical printer success.
        // Only advance the prepared batch once; retries of the same prepared sheet
        // do not issue another request or silently discard the remaining copies.
        const subtract = (current: Record<number, number>) => {
          const next = { ...current };
          for (const item of requestedItems) {
            next[item.variantId] = Math.max(0, (next[item.variantId] ?? (receiptMode ? 0 : 1)) - item.copies);
          }
          return next;
        };
        if (receiptMode) setRemaining(subtract);
        else {
          setCopies(subtract);
          if (standardPending === totalLabels) onOpenChange(false);
        }
      });
    } catch (error) {
      toast({
        title: t("retail.retailLabels.couldNotPrintLabels"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {portal}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && busy) return;
          if (!next) cancelPrepared();
          onOpenChange(next);
        }}
      >
        <DialogContent
          className="flex min-w-0 flex-col gap-3 overflow-hidden sm:max-w-3xl"
          data-testid="retail-label-dialog"
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>{receiptMode ? "Print received stock labels" : "Print barcode labels"}</DialogTitle>
            <DialogDescription>
              <span className="font-medium text-foreground">{t("retail.retailLabels.thermal5840Mm")}</span>{" "}
              {t("retail.retailLabels.largerRollLabels")}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex-1 space-y-4 overflow-x-hidden pr-1" data-testid="retail-label-scroll-body">
            {receiptMode && (
              <div className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium">
                  {receiptPending === 0
                    ? "All receipt label batches prepared"
                    : `${receiptPending.toLocaleString()} received-unit labels remaining`}
                </p>
                <p className="text-xs text-muted-foreground">{t("retail.retailLabels.eachJobPreparesUpTo500")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSelected(
                        new Set(
                          items.filter((item) => (remaining[item.variantId] ?? 0) > 0).map((item) => item.variantId)
                        )
                      )
                    }
                  >
                    {t("retail.retailLabels.selectAllRemaining")}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                    {t("retail.retailLabels.clearSelection")}
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <Label>{receiptMode ? "Received quantity per variant" : "Copies"}</Label>
                {!receiptMode && items.some((item) => (item.stockQuantity ?? 0) > 0) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-w-0 whitespace-normal text-left"
                    disabled={busy || printing}
                    onClick={() =>
                      setCopies(
                        Object.fromEntries(
                          items.map((item) => [item.variantId, Math.max(0, Math.round(item.stockQuantity ?? 0))])
                        )
                      )
                    }
                  >
                    {t("retail.retailLabels.onePerUnitInStock")}
                  </Button>
                )}
              </div>
              <div className="min-w-0 space-y-2">
                {items.map((item) => (
                  <div key={item.variantId} className="flex min-w-0 items-center gap-2 rounded-md border p-2 sm:gap-3">
                    {receiptMode && (
                      <Checkbox
                        aria-label={t("retail.retailLabels.include", { title: String(item.title) })}
                        checked={selected.has(item.variantId)}
                        disabled={(remaining[item.variantId] ?? 0) === 0 || busy || printing}
                        onCheckedChange={(checked) =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (checked === true) next.add(item.variantId);
                            else next.delete(item.variantId);
                            return next;
                          })
                        }
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="whitespace-normal text-sm font-medium [overflow-wrap:anywhere]" data-no-translate>
                        {item.title}
                      </div>
                      <div className="break-all font-mono text-xs text-muted-foreground">{item.barcode}</div>
                      {receiptMode && (
                        <div className="text-xs text-muted-foreground">
                          {tNode("retail.retailLabels.receivedUnprepared", {
                            receivedQuantity: item.receivedQuantity ?? 0,
                          })}{" "}
                          {remaining[item.variantId] ?? 0}
                        </div>
                      )}
                    </div>
                    {receiptMode ? (
                      <div className="w-20 shrink-0 text-right text-sm tabular-nums">
                        {receiptJob.find((entry) => entry.variantId === item.variantId)?.copies ?? 0}
                        <span className="block text-xs text-muted-foreground">
                          {t("retail.retailLabels.thisBatch")}
                        </span>
                      </div>
                    ) : (
                      <NumericInput
                        min={0}
                        max={1000000}
                        disabled={busy || printing}
                        className="w-20 min-w-0 shrink-0"
                        aria-label={t("retail.retailLabels.copies")}
                        value={copies[item.variantId] ?? 1}
                        onChange={(event) =>
                          setCopies((current) => ({
                            ...current,
                            [item.variantId]: Math.min(
                              1000000,
                              Math.max(0, Math.round(Number(event.target.value) || 0))
                            ),
                          }))
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <p className="text-xs text-muted-foreground" data-i18n-ui>
              {receiptMode
                ? "Labels show the brand, category, color, size and stored barcode without any prices. Browser print cancellation cannot be detected; reopen this receipt to prepare reprints if needed."
                : "Reprinting uses the same barcode. Labels scan straight into the Retail POS."}
            </p>
          </DialogBody>
          <div className="min-w-0 shrink-0 space-y-1">
            {!receiptMode && standardPending > totalLabels && (
              <p className="text-sm text-muted-foreground">
                {tNode("retail.retailLabels.labelsRemainingInTheNextBatch", { standardPending, totalLabels })}
              </p>
            )}
            {printError && (
              <p role="alert" className="break-words text-sm text-destructive">
                {printError}
              </p>
            )}
            {ready && <p className="text-sm">{t("retail.retailLabels.labelsReadyIfThePrintDialog")}</p>}
          </div>
          <DialogFooter
            className="min-w-0 shrink-0 border-t pt-3 sm:border-t sm:pt-3"
            data-testid="retail-label-actions"
          >
            <Button
              type="button"
              variant="outline"
              className="min-w-0 whitespace-normal"
              disabled={busy}
              onClick={() => {
                cancelPrepared();
                onOpenChange(false);
              }}
            >
              {receiptMode ? "Done / skip printing" : "Cancel"}
            </Button>
            <Button
              type="button"
              className="min-w-0 whitespace-normal"
              onClick={() => (ready ? printPrepared() : void submit())}
              disabled={busy || (!ready && (printing || !totalLabels || (receiptMode && !selectedPending)))}
            >
              <Printer className="mr-2 h-4 w-4" />
              {ready
                ? "Print now"
                : busy || printing
                  ? "Preparing…"
                  : receiptMode
                    ? totalLabels
                      ? `Print next batch (${totalLabels})`
                      : "Select labels"
                    : `Print labels (${totalLabels})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
