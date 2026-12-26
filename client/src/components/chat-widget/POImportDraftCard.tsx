import { CodeLabel } from "@/components/CodeLabel";
import { formatFixed } from "@/lib/format";
import { useState } from "react";
import { useLocation } from "wouter";
import { Upload, Loader2, ChevronUp, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { POImportDraft, POImportResult, PODraftLine } from "./chatWidgetTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { POImportSuccessSummary } from "./POImportSuccessSummary";
import { POImportDraftFields } from "./POImportDraftFields";
import { PoPreviewHeading } from "./PoPreviewHeading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function POImportDraftCard({
  draft,
  onConfirm,
  onDismiss,
  isSubmitting,
  result,
  importError,
}: {
  draft: POImportDraft;
  onConfirm: (resolved: unknown) => void;
  onDismiss: () => void;
  isSubmitting: boolean;
  result: POImportResult | null;
  importError: string | null;
}) {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  const [, setLocation] = useLocation();
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const downloadVerification = async (proformaId: number | string, reference: string) => {
    if (!result) return;
    try {
      await downloadFromUrl(
        `/api/suppliers/${result.supplierId}/containers/${result.containerId}/verification-export.xlsx?proformaId=${proformaId}`,
        { fileName: exportFileName(`container verification ${result.containerNumber} ${reference}`, "xlsx") }
      );
    } catch (error) {
      toast({
        title: t("chat.exportFailed"),
        description: error instanceof Error ? error.message : t("chat.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };
  // A USD-base / ZMW-display company must confirm the invoice currency; the
  // parsed draft defaults to USD and must never silently book Kwacha as dollars.
  const requiresCurrencyConfirmation = selectedCompany?.displayCurrency?.toUpperCase() === "ZMW";
  const [currency, setCurrency] = useState(draft.currency);
  const [currencyConfirmed, setCurrencyConfirmed] = useState(false);

  const [supplierId, setSupplierId] = useState<number | null>(draft.supplierId);
  const [poNumber, setPoNumber] = useState(draft.poNumber);
  const [containerNumber, setContainerNumber] = useState(draft.containerNumber);
  const [importDate, setImportDate] = useState(draft.importDate);
  const [lines, setLines] = useState<PODraftLine[]>(draft.lines);
  const [charges, setCharges] = useState(draft.charges);
  const [showCharges, setShowCharges] = useState(false);

  const resolveItem = (idx: number, itemId: number) => {
    const item = draft.allStockItems.find((s) => s.id === itemId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? { ...l, stockItemId: itemId, stockItemName: item?.name || "", itemName: item?.name || l.rawName }
          : l
      )
    );
  };

  const itemsTotal = lines.reduce((s, l) => s + parseFloat(l.qty) * parseFloat(l.rate), 0);
  const chargesTotal =
    charges.freight +
    charges.surcharge +
    charges.fumigation +
    charges.documentCharges -
    charges.discount +
    charges.otherCharges;
  const grandTotal = itemsTotal + chargesTotal;

  const unresolvedCount = lines.filter((l) => !l.stockItemId).length;
  const canImport =
    supplierId &&
    poNumber &&
    containerNumber &&
    unresolvedCount === 0 &&
    (!requiresCurrencyConfirmation || currencyConfirmed);

  const handleImport = () => {
    onConfirm({
      poNumber,
      containerNumber,
      importDate,
      currency,
      ...(requiresCurrencyConfirmation ? { currencyConfirmed: true } : {}),
      supplierId,
      lines: lines.map((l) => ({ ...l, itemName: l.itemName || l.rawName })),
      charges,
    });
  };

  const renderLoader2 = () => (
    <div className="border-t px-3 py-2">
      <div className="flex items-center justify-between text-xs text-muted-foreground mb-0.5">
        <span>{t("chat.itemsTotal")}</span>
        <span>{formatFixed(itemsTotal)}</span>
      </div>
      {chargesTotal !== 0 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground mb-0.5">
          <span>{t("chat.charges")}</span>
          <span>{formatFixed(chargesTotal)}</span>
        </div>
      )}
      <div className="flex items-center justify-between text-sm font-semibold mt-1 mb-2">
        <span>{t("chat.grandTotal")}</span>
        <span>
          {currency} {formatFixed(grandTotal)}
        </span>
      </div>
      {unresolvedCount > 0 && (
        <p className="text-[11px] text-warning-soft-foreground mb-2">
          {tNode("chat.itemSStillNeed", { unresolvedCount })}
        </p>
      )}
      {!supplierId && <p className="text-[11px] text-warning-soft-foreground mb-2">{t("chat.pleaseSelectSupplier")}</p>}
      {importError && (
        <p className="text-[11px] text-destructive-soft-foreground mb-2 bg-destructive-soft rounded-sm px-2 py-1.5">
          {importError}
        </p>
      )}
      <Button
        size="sm"
        className="w-full h-7 text-xs bg-orange-600 hover:bg-orange-600 text-white"
        onClick={handleImport}
        disabled={!canImport || isSubmitting}
        data-testid="button-confirm-po-import"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-3 w-3 me-1 animate-spin" /> {t("chat.importing")}
          </>
        ) : (
          <>
            <Upload className="h-3 w-3 me-1" /> {t("chat.importPo")}
          </>
        )}
      </Button>
    </div>
  );
  return (
    <div
      className="mt-2 rounded-md border border-warning-soft-border bg-warning-soft overflow-hidden"
      data-testid="po-import-draft-card"
    >
      <PoPreviewHeading {...{ unresolvedCount, onDismiss }} />

      {result ? (
        <POImportSuccessSummary
          result={result}
          fmt={formatFixed}
          setLocation={setLocation}
          downloadVerification={downloadVerification}
        />
      ) : (
        <div>
          {/* PO header fields */}
          <POImportDraftFields
            poNumber={poNumber}
            setPoNumber={setPoNumber}
            containerNumber={containerNumber}
            setContainerNumber={setContainerNumber}
            importDate={importDate}
            setImportDate={setImportDate}
            requiresCurrencyConfirmation={requiresCurrencyConfirmation}
            currencyConfirmed={currencyConfirmed}
            currency={currency}
            setCurrency={setCurrency}
            setCurrencyConfirmed={setCurrencyConfirmed}
            draft={draft}
            supplierId={supplierId}
            setSupplierId={setSupplierId}
          />

          {/* Line items */}
          <div className="border-t mt-1">
            <ItemSection />
            <div className="divide-y max-h-52 overflow-y-auto">
              {lines.map((line, i) => (
                <div key={i} className="px-3 py-1.5">
                  {line.stockItemId ? (
                    <div className="grid grid-cols-[1fr_48px_56px_60px] gap-x-1 items-center">
                      <span className="text-xs truncate" title={line.stockItemName || line.rawName}>
                        {line.stockItemName || line.rawName}
                      </span>
                      <span className="text-xs text-end">{parseFloat(line.qty).toLocaleString()}</span>
                      <span className="text-xs text-end">{formatFixed(line.rate)}</span>
                      <span className="text-xs text-end font-medium">{formatFixed(line.lineTotal)}</span>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-xs text-warning-soft-foreground truncate">
                          {line.rawName} {line.rawCode ? `(${line.rawCode})` : ""}
                        </span>
                        <span className="text-xs text-end shrink-0">{formatFixed(line.lineTotal)}</span>
                      </div>
                      <Select value="" onValueChange={(v) => resolveItem(i, Number(v))}>
                        <SelectTrigger
                          className="h-6 text-[11px]"
                          aria-label={t("chat.item")}
                          data-testid={`select-item-${i}`}
                        >
                          <SelectValue placeholder={t("chat.mapStockItem")} />
                        </SelectTrigger>
                        <SelectContent>
                          {draft.allStockItems.map((s) => (
                            <SelectItem key={s.id} value={String(s.id)}>
                              {s.name} {s.code ? `(${s.code})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Charges collapsible */}
          <div className="border-t">
            <button
              className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] text-muted-foreground hover:bg-muted/30"
              onClick={() => setShowCharges((s) => !s)}
            >
              <span>{t("chat.chargesDeductions")}</span>
              <div className="flex items-center gap-1">
                <span className="text-foreground font-medium">{formatFixed(chargesTotal)}</span>
                {showCharges ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </div>
            </button>
            {showCharges && (
              <div className="px-3 pb-2 grid grid-cols-2 gap-x-3 gap-y-1">
                {(["freight", "surcharge", "fumigation", "documentCharges", "discount", "otherCharges"] as const).map(
                  (key) => (
                    <label className="block" key={key}>
                      <span className="block text-[11px] text-muted-foreground capitalize mb-0.5">
                        {key === "documentCharges" ? (
                          t("chat.docCharges")
                        ) : (
                          <CodeLabel code={key === "otherCharges" ? "other" : key} />
                        )}
                      </span>
                      <NumericInput
                        min="0"
                        step="0.01"
                        value={charges[key]}
                        onChange={(e) => setCharges((prev) => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }))}
                        className="h-6 text-xs"
                      />
                    </label>
                  )
                )}
              </div>
            )}
          </div>
          {/* Totals + Import */}
          {renderLoader2()}
        </div>
      )}
    </div>
  );
}

function ItemSection() {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="grid grid-cols-[1fr_48px_56px_60px] gap-x-1 px-3 py-1 bg-muted/40 text-[11px] text-muted-foreground font-medium">
      <span>{t("chat.item")}</span>
      <span className="text-end">{t("chat.qty")}</span>
      <span className="text-end">{t("chat.rate")}</span>
      <span className="text-end">{t("chat.total")}</span>
    </div>
  );
}
