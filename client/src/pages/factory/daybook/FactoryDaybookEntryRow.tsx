/**
 * A single expanded daybook entry inside a condensed group row.
 *
 * One table row in the shared Daybook table. Carries the per-entry action
 * affordances unchanged: view details, the
 * container "pencil" jump, the source-record edit link, voucher void and the
 * admin hard-delete — including their exact visibility rules. When amounts are
 * hidden by ERP cost permissions only view/pencil remain, as before.
 */
import { Eye, ExternalLink, Trash2, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { daybookComparisonOrderId } from "./daybookComparisonOrder";
import { DaybookRowMoney } from "./DaybookRowMoney";
import { cn } from "@/lib/utils";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatDaybookDescription, VOUCHER_TX_TYPES } from "./daybookUtils";
import type { DaybookEntry } from "./types";
import type { FactoryDaybookModel } from "./useFactoryDaybookModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

const VOIDABLE_TX_TYPES = ["PAYMENT", "RECEIPT", "JOURNAL"];

function resolvePencilTarget(entry: DaybookEntry): string | null {
  const inlineMeta = (() => {
    try {
      return JSON.parse(entry.metaJson || "{}");
    } catch {
      return {};
    }
  })();
  if (entry.txType === "CONTAINER_IMPORT" && entry.referenceId) return `/factory/containers?edit=${entry.referenceId}`;
  if (entry.txType === "OFFLOAD_RAW_STOCK" && inlineMeta.containerId)
    return `/factory/containers?edit=${inlineMeta.containerId}`;
  if (entry.txType === "COMMISSION" && inlineMeta.containerId)
    return `/factory/containers?edit=${inlineMeta.containerId}`;
  if (entry.txType === "OTHER_CHARGE" && entry.referenceId) return `/factory/containers?edit=${entry.referenceId}`;
  return null;
}

export function FactoryDaybookEntryRow({ entry, model }: { entry: DaybookEntry; model: FactoryDaybookModel }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { isAdminOrOwner, showAmounts, navigate } = model;
  const isBaleTransfer = entry.txType === "BALE_TRANSFER";
  const isVoucherBacked = entry.referenceTable === "vouchers" && !!entry.referenceId;
  const canEdit = getCanEdit(entry);
  const pencilTarget = resolvePencilTarget(entry);
  const showPencil = pencilTarget && isAdminOrOwner;
  const comparisonOrderId = showAmounts ? daybookComparisonOrderId(entry) : null;

  const viewButton = (
    <Button
      size="icon"
      variant="ghost"
      className="h-6 w-6"
      title={t("factory-books.viewDetails")}
      aria-label={t("factory-books.viewDetails")}
      onClick={(e) => {
        e.stopPropagation();
        model.setViewEntry(entry);
      }}
      data-testid={`button-view-${entry.id}`}
    >
      <Eye className="h-3 w-3" />
    </Button>
  );

  const pencilButton = showPencil && (
    <Button
      size="icon"
      variant="ghost"
      className="h-6 w-6"
      title={t("factory-books.goToContainer")}
      aria-label={t("factory-books.goToContainer")}
      onClick={(e) => {
        e.stopPropagation();
        if (pencilTarget) navigate(pencilTarget);
      }}
      data-testid={`button-pencil-${entry.id}`}
    >
      <Pencil className="h-3 w-3 text-warning-soft-foreground" />
    </Button>
  );
  const renderButton = () =>
    showAmounts &&
    isAdminOrOwner &&
    isVoucherBacked &&
    VOIDABLE_TX_TYPES.includes(entry.txType) && (
      <Button
        size="icon"
        variant="ghost"
        className="h-6 w-6"
        title={t("factory-books.deleteVoucherAndReverse")}
        aria-label={t("factory-books.deleteVoucherAndReverse")}
        onClick={(e) => {
          e.stopPropagation();
          model.setVoidEntry(entry);
        }}
        data-testid={`button-void-voucher-${entry.id}`}
      >
        <Trash2 className="h-3 w-3" />
      </Button>
    );
  return (
    <TableRow
      data-testid={`row-expanded-${entry.id}`}
      onClick={isBaleTransfer ? (e) => model.handleEntryClick(entry, e) : undefined}
      className={cn("bg-muted/20", isBaleTransfer && "cursor-pointer")}
    >
      <TableCell className="sticky start-0 z-10 w-full max-w-0 overflow-hidden bg-inherit ps-16">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm" title={formatDaybookDescription(entry)}>
            {formatDaybookDescription(entry)}
          </span>
          {entry.optional && <OptionalSection entry={entry} />}
        </div>
      </TableCell>
      <TableCell />
      <TableCell className="text-end">
        <div className="flex items-center justify-end gap-1">
          {showAmounts && <DaybookRowMoney entry={entry} projection={model.exportProjection} />}
          {comparisonOrderId !== null && <FactoryDocumentCompareButton kind="invoice" id={comparisonOrderId} />}
          {viewButton}
          {pencilButton}
          {showAmounts && canEdit && (
            <Button
              size="icon"
              variant="ghost"
              className="h-6 w-6"
              title={t("factory-books.edit")}
              aria-label={t("factory-books.edit")}
              onClick={(e) => {
                e.stopPropagation();
                model.editSourceRecord(entry);
              }}
              data-testid={`button-edit-source-${entry.id}`}
            >
              <ExternalLink className="h-3 w-3" />
            </Button>
          )}
          {renderButton()}
          {/* Source-backed bonus rows use the reversal transaction, never hard delete.
          All other non-voucher rows retain their existing admin delete flow. */}
          {canShowAmounts(showAmounts, isAdminOrOwner, entry, isVoucherBacked) && (
            <Button
              size="icon"
              variant="ghost"
              className="h-6 w-6"
              title={
                entry.txType.startsWith("PRODUCTION_TARGET_")
                  ? t("factory-books.removeBonusPaymentAnd2")
                  : t("factory-books.deleteEntry2")
              }
              aria-label={
                entry.txType.startsWith("PRODUCTION_TARGET_")
                  ? t("factory-books.removeBonusPaymentAnd2")
                  : t("factory-books.deleteEntry2")
              }
              onClick={(e) => {
                e.stopPropagation();
                model.setDeleteEntry(entry);
              }}
              data-testid={`button-delete-${entry.id}`}
            >
              <Trash2 className="h-3 w-3 text-destructive/70" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function OptionalSection({ entry }: { entry: DaybookEntry }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <Badge
      variant="outline"
      className="shrink-0 text-xs text-muted-foreground"
      data-testid={`badge-optional-${entry.id}`}
    >
      {t("factory-books.optional")}
    </Badge>
  );
}

function canShowAmounts(showAmounts: boolean, isAdminOrOwner: boolean, entry: DaybookEntry, isVoucherBacked: boolean) {
  return (
    showAmounts &&
    isAdminOrOwner &&
    entry.id > 0 &&
    entry.txType !== "SUPPLIER_FX_TRANSFER" &&
    entry.txType !== "PRODUCTION_TARGET_BONUS_REVERSAL" &&
    entry.txType !== "PRODUCTION_TARGET_WEEKLY_BONUS_REVERSAL" &&
    !(isVoucherBacked && VOIDABLE_TX_TYPES.includes(entry.txType))
  );
}

function getCanEdit(entry: DaybookEntry) {
  return !!VOUCHER_TX_TYPES[entry.txType] && !!entry.referenceId && entry.txType !== "BALE_STOCK_ENTRY";
}
