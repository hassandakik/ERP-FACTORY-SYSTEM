// Standalone pieces of the ERP POS sale screen, each with its own typed props:
// the saved-drafts dialog and the hidden stock-level print template.
import { PlainPageTitle } from "@/components/PlainPageTitle";
import { formatDateTime } from "@/lib/format";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Trash2, Check } from "lucide-react";
import type { RefObject } from "react";
import type { Location, PosDraftSummary, PosStockPrintRow } from "./posTypes";
import { activationProps } from "@/lib/keyboardActivation";
import { confirmDestructive } from "@/components/ConfirmHost";
import { draftTotalLabel, type DraftMoneyView } from "../sale/posDraftDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** The saved-drafts list: open a draft into the grid, or delete it. */
export interface PosDraftsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  drafts: PosDraftSummary[];
  onLoad: (id: number, legacyCurrency?: string) => void;
  draftCurrency?: DraftMoneyView;
  legacyCurrencyChoices?: readonly string[];
  deleteDraft: { isPending?: boolean; mutate: (id: number) => void };
  /** False for view-only accounts: drafts can be opened but not deleted. */
  allowDraftMutations: boolean;
}

export function PosDraftsDialog({
  open,
  onOpenChange,
  drafts,
  onLoad,
  draftCurrency,
  legacyCurrencyChoices,
  deleteDraft,
  allowDraftMutations,
}: PosDraftsDialogProps) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("pos.pOSDialogs.drafts")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("pos.pOSDialogs.youHaveUnsavedTransactionDraftsFor", { count: drafts.length })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="max-h-[300px] overflow-y-auto space-y-2 my-4 max-sm:max-h-none max-sm:overflow-visible">
          {drafts.map((draft) => (
            <DraftListItem
              key={draft.id}
              draft={draft}
              onLoad={onLoad}
              draftCurrency={draftCurrency}
              legacyCurrencyChoices={legacyCurrencyChoices}
              deleteDraft={deleteDraft}
              allowDraftMutations={allowDraftMutations}
            />
          ))}
        </div>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-close-drafts">
            {t("pos.pOSDialogs.close")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DraftListItem({
  draft,
  onLoad,
  draftCurrency,
  legacyCurrencyChoices = [],
  deleteDraft,
  allowDraftMutations,
}: Pick<
  PosDraftsDialogProps,
  "onLoad" | "deleteDraft" | "allowDraftMutations" | "draftCurrency" | "legacyCurrencyChoices"
> & { draft: PosDraftSummary }) {
  const { tNode, t } = useModuleTranslation(posCatalog);
  const needsCurrency = !draft.currencyCode && legacyCurrencyChoices.length > 1;

  return (
    <div className="flex items-center justify-between p-3 border rounded-md hover:bg-muted/50 transition-colors">
      <div className="flex-1 min-w-0 me-4" {...(needsCurrency ? {} : activationProps(() => onLoad(draft.id)))}>
        {(() => {
          const count = parseInt(String(draft.item_count ?? draft.itemCount ?? 0), 10);
          const totalQty = parseFloat(String(draft.total_qty ?? draft.totalQty ?? 0));
          const totalAmount = parseFloat(String(draft.total_amount ?? draft.totalAmount ?? 0));
          return (
            <>
              <p className="text-sm font-medium">
                {count === 0
                  ? t("pos.emptyDraft")
                  : t("pos.itemsQty", {
                      count: Number(count),
                      count2: count,
                      value: totalQty % 1 === 0 ? totalQty : totalQty.toFixed(2),
                    })}
              </p>
              {count > 0 && (
                <p className="text-xs text-muted-foreground font-medium">
                  {tNode("pos.pOSDialogs.total", {
                    totalAmount: draftTotalLabel(draft, totalAmount, draftCurrency),
                  })}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {formatDateTime(
                  String(draft.updated_at || draft.updatedAt || draft.created_at || draft.createdAt || "")
                )}
              </p>
            </>
          );
        })()}
      </div>
      <DraftListActions
        {...{ draft, onLoad, legacyCurrencyChoices, deleteDraft, allowDraftMutations, needsCurrency }}
      />
    </div>
  );
}

/** Hidden printer template for the shop's stock-level report (printed by usePosStockReport). */
export interface PosStockPrintTemplateProps {
  printRef: RefObject<HTMLDivElement | null>;
  activeLocation: Location | null;
  rows: PosStockPrintRow[];
}

export function PosStockPrintTemplate({ printRef, activeLocation, rows: stockInventory }: PosStockPrintTemplateProps) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  return (
    <div style={{ display: "none" }}>
      <div
        ref={printRef as React.RefObject<HTMLDivElement>}
        className="p-8 bg-white text-black"
        style={{ width: "800px", fontFamily: "monospace" }}
      >
        <div className="text-center border-b-2 border-black pb-4 mb-4">
          <PlainPageTitle className="text-2xl uppercase">{t("pos.pOSDialogs.stockLevelReport")}</PlainPageTitle>
          <p className="text-lg">
            {tNode("pos.pOSDialogs.location", { name: activeLocation?.name, code: activeLocation?.code })}
          </p>
          <p className="text-sm">
            {t("pos.pOSDialogs.printed")} {formatDateTime(new Date())}
          </p>
        </div>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b-2 border-black">
              <th className="text-start py-2">{t("pos.pOSDialogs.itemDescription")}</th>
              <th className="text-start py-2">CODE</th>
              <th className="text-end py-2">QTY</th>
            </tr>
          </thead>
          <tbody>
            {stockInventory.map((item, idx) => (
              <tr key={idx} className="border-b border-border">
                <td className="py-2 font-bold">{item.stockItemName}</td>
                <td className="py-2">{item.stockItemCode}</td>
                <td className="py-2 text-end font-bold">{item.stock}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-black">
              <td colSpan={2} className="py-2 font-bold text-end">
                {t("pos.pOSDialogs.totalUnits")}
              </td>
              <td className="py-2 text-end font-bold">
                {stockInventory.reduce((sum, item) => sum + (Number(item.stock) || 0), 0)}
              </td>
            </tr>
          </tfoot>
        </table>
        <div className="mt-8 text-center text-sm border-t pt-4">
          <p>{t("pos.pOSDialogs.endOfReport")}</p>
        </div>
      </div>
    </div>
  );
}

function DraftListActions({
  draft,
  onLoad,
  legacyCurrencyChoices = [],
  deleteDraft,
  allowDraftMutations,
  needsCurrency,
}: Pick<PosDraftsDialogProps, "onLoad" | "deleteDraft" | "allowDraftMutations" | "legacyCurrencyChoices"> & {
  draft: PosDraftSummary;
  needsCurrency: boolean;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  return (
    <div className="flex items-center gap-1">
      {needsCurrency ? (
        <div className="flex flex-col gap-1">
          {legacyCurrencyChoices.map((code) => (
            <Button key={code} variant="outline" size="sm" onClick={() => onLoad(draft.id, code)}>
              {tNode("pos.pOSDialogs.openAsCurrency", { currency: code })}
            </Button>
          ))}
        </div>
      ) : (
        <Button
          aria-label={t("pos.pOSDialogs.open")}
          variant="ghost"
          size="icon"
          onClick={() => onLoad(draft.id)}
          data-testid={`button-load-draft-${draft.id}`}
        >
          <Check className="h-4 w-4 text-success-soft-foreground" />
        </Button>
      )}
      {allowDraftMutations && (
        <Button
          aria-label={t("pos.pOSDialogs.delete")}
          variant="ghost"
          size="icon"
          onClick={() =>
            void confirmDestructive(t("pos.delete")).then((confirmed) => {
              if (confirmed) deleteDraft.mutate(draft.id);
            })
          }
          disabled={deleteDraft.isPending}
          data-testid={`button-delete-draft-${draft.id}`}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      )}
    </div>
  );
}
