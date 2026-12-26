/**
 * One proforma card in the Factory Proformas list: the expandable header
 * (stats chips + actions) and the expanded toolbar, price-lines section, and
 * footer.
 *
 * Extracted from FactoryProformas.tsx during the P1 god-file split. Purely
 * presentational — the page model owns all queries, mutations, and dialog
 * state; this card only renders and forwards user intent.
 */

import { ArrowRightLeft, ChevronDown, ChevronRight, MoreHorizontal, Package, Pencil, Star, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { effectivePricePerBale } from "./utils";
import type { Proforma, ProformaLine } from "./types";
import type { FactoryRecordChangeAccess } from "../invoice-detail-bilingual/factoryRecordChangeAccess";
import { ProformaCardDetails, type ProformaMutationLike } from "./ProformaCardDetails";
import { ghostIcon } from "@/pages/factory/shared/proformaA11y";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

interface ProformaCardProps {
  /** View Only / Create Only access: hides or disables proforma changes. */
  recordChanges: FactoryRecordChangeAccess;
  proforma: Proforma;
  isExpanded: boolean;
  onToggleExpand: () => void;
  /** Lazy detail for the expanded card (lines), if already fetched. */
  detailProforma: { lines: ProformaLine[] } | undefined;
  detailLoading: boolean;
  detailError: boolean;
  onDetailRefetch: () => void;
  /** The customer currently selected in the header (as in the original page). */
  customerId: string | number | null;
  hideProformaPrice: boolean;
  canEdit: boolean;
  formatAmount: (amount: number | string | null | undefined) => string;
  formatProformaDate: (createdAt: string | null, updatedAt: string | null) => { label: string; value: string };
  navigate: (path: string) => void;
  toggleActiveMutation: ProformaMutationLike<{ id: number; isActive: boolean }>;
  deleteProformaMutation: ProformaMutationLike<number>;
  renameProforma: (proforma: Proforma, currentName: string) => void;
  transferProforma: (proforma: Proforma) => void;
  onAssignDestination: (proforma: Proforma) => void;
  setPendingDelete: (action: (() => void) | null) => void;
  // "Add Item" wiring (dialog state lives in the page model)
  onAddLine: () => void;
  saveAgreedPricesMutation: ProformaMutationLike<number>;
  applyAgreedPricesMutation: ProformaMutationLike<number>;
  applyProductionPricesMutation: ProformaMutationLike<number>;
  applyCatalogPricesMutation: ProformaMutationLike<number>;
  // Inline quantity editing
  inlineQtyLineId: number | null;
  inlineQtyValue: string;
  onInlineQtyValueChange: (value: string) => void;
  onInlineQtyEdit: (lineId: number, currentQuantity: number) => void;
  onInlineQtyCancel: () => void;
  commitInlineQty: (lineId: number) => void;
  // Line editing / deletion
  onEditLine: (line: ProformaLine) => void;
  deleteLineMutation: ProformaMutationLike<number>;
}

export function ProformaCard(props: ProformaCardProps) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { toast } = useToast();
  const {
    proforma,
    isExpanded,
    onToggleExpand,
    detailProforma,
    detailLoading,
    detailError,
    onDetailRefetch,
    customerId,
    hideProformaPrice,
    canEdit,
    formatAmount,
    formatProformaDate,
    navigate,
    toggleActiveMutation,
    deleteProformaMutation,
    renameProforma,
    transferProforma,
    onAssignDestination,
    setPendingDelete,
    onAddLine,
    saveAgreedPricesMutation,
    applyAgreedPricesMutation,
    applyProductionPricesMutation,
    applyCatalogPricesMutation,
    inlineQtyLineId,
    inlineQtyValue,
    onInlineQtyValueChange,
    onInlineQtyEdit,
    onInlineQtyCancel,
    commitInlineQty,
    onEditLine,
    deleteLineMutation,
    recordChanges,
  } = props;

  const recordChangeReason = recordChanges.reason ?? undefined;
  const { displayLines, totalQty, totalWeight, totalAmount } = summarizeProforma(detailProforma, proforma);
  const lineCount = detailProforma ? displayLines.length : Number(proforma.lineCount || 0);
  const d = formatProformaDate(proforma.createdAt, proforma.updatedAt);

  const renderFactoryDocumentCompareButton = () => (
    <div className="ms-auto flex shrink-0 items-center gap-0.5">
      {!hideProformaPrice && <FactoryDocumentCompareButton kind="proforma" id={proforma.id} />}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-lg hover:bg-warning-soft"
        onClick={() => toggleActiveMutation.mutate({ id: proforma.id, isActive: !proforma.isActive })}
        disabled={toggleActiveMutation.isPending || !recordChanges.allowed}
        data-testid={`button-toggle-active-proforma-${proforma.id}`}
        title={
          recordChanges.reason ?? (proforma.isActive ? t("factory-sales.deactivate") : t("factory-sales.setActive"))
        }
      >
        <Star
          className={
            proforma.isActive ? "h-4 w-4 fill-yellow-400 text-warning-soft-foreground" : "h-4 w-4 text-muted-foreground"
          }
        />
      </Button>
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              {...ghostIcon(t("factory-sales.actions"))}
              className="h-8 w-8 rounded-lg hover:bg-violet-500/10"
              data-testid={`button-proforma-menu-${proforma.id}`}
            >
              <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => renameProforma(proforma, proforma.name)}
              data-testid={`button-rename-proforma-${proforma.id}`}
            >
              <Pencil className="h-3.5 w-3.5 me-2" />
              {t("factory-sales.rename")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => transferProforma(proforma)}
              data-testid={`button-transfer-proforma-${proforma.id}`}
            >
              <ArrowRightLeft className="h-3.5 w-3.5 me-2" />
              {t("factory-sales.transferCustomer")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => setPendingDelete(() => () => deleteProformaMutation.mutate(proforma.id))}
              data-testid={`button-delete-proforma-${proforma.id}`}
            >
              <Trash2 className="h-3.5 w-3.5 me-2" />
              {t("factory-sales.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
  return (
    <div
      data-testid={`card-proforma-${proforma.id}`}
      className={`overflow-hidden rounded-2xl border border-violet-500/15 bg-card shadow-sm transition-shadow dark:border-violet-400/20 ${isExpanded ? "shadow-md shadow-violet-500/5" : "hover:shadow-md"} ${!proforma.isActive ? "opacity-60" : ""}`}
    >
      {/* Card header row */}
      <div className="flex flex-wrap items-center gap-2 border-b border-violet-500/10 bg-blue-500/[0.10] px-4 py-3.5 dark:bg-blue-600/25 sm:px-5">
        {/* Expand toggle */}
        <button
          className="flex min-w-[170px] flex-1 items-center gap-2.5 rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          onClick={onToggleExpand}
          data-testid={`button-expand-proforma-${proforma.id}`}
        >
          {isExpanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
          )}
          <span className="truncate text-base font-bold tracking-tight sm:text-lg">{proforma.name}</span>
          {renderBadge(proforma)}
          {proforma.isActive && <ActiveSection proforma={proforma} />}
        </button>

        {/* Stats chips (hidden on tiny screens) */}
        <div className="order-3 hidden w-full flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground sm:flex lg:order-none lg:w-auto lg:shrink-0">
          <span data-testid={`badge-lines-count-${proforma.id}`} className="flex items-center gap-1 font-medium">
            <Package className="h-3 w-3" />
            {tNode("factory-sales.lines", { lineCount })}
          </span>
          {totalQty > 0 && (
            <span data-testid={`text-total-qty-${proforma.id}`} className="font-mono">
              {tNode("factory-sales.bales", { totalQty: totalQty.toLocaleString() })}
            </span>
          )}
          {totalWeight > 0 && (
            <span data-testid={`text-total-weight-${proforma.id}`} className="font-mono">
              {tNode("factory-sales.kg", {
                totalWeight: formatNumber(totalWeight, { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
              })}
            </span>
          )}
          {!hideProformaPrice && totalAmount > 0 && (
            <span data-testid={`text-total-amount-${proforma.id}`} className="font-mono font-bold text-foreground">
              {formatAmount(totalAmount)}
            </span>
          )}
          {d.value && (
            <span data-testid={`text-proforma-date-${proforma.id}`} className="text-muted-foreground/70">
              {d.label} {d.value}
            </span>
          )}
        </div>
        {/* Action buttons */}
        {renderFactoryDocumentCompareButton()}
      </div>

      {/* Expanded content */}
      {isExpanded && (
        <ProformaCardDetails
          canEdit={canEdit}
          onAssignDestination={onAssignDestination}
          proforma={proforma}
          onAddLine={onAddLine}
          navigate={navigate}
          customerId={customerId}
          saveAgreedPricesMutation={saveAgreedPricesMutation}
          recordChanges={recordChanges}
          recordChangeReason={recordChangeReason}
          applyAgreedPricesMutation={applyAgreedPricesMutation}
          applyProductionPricesMutation={applyProductionPricesMutation}
          applyCatalogPricesMutation={applyCatalogPricesMutation}
          toast={toast}
          displayLines={displayLines}
          detailLoading={detailLoading}
          detailError={detailError}
          onDetailRefetch={onDetailRefetch}
          hideProformaPrice={hideProformaPrice}
          formatAmount={formatAmount}
          inlineQtyLineId={inlineQtyLineId}
          inlineQtyValue={inlineQtyValue}
          onInlineQtyValueChange={onInlineQtyValueChange}
          onInlineQtyEdit={onInlineQtyEdit}
          onInlineQtyCancel={onInlineQtyCancel}
          commitInlineQty={commitInlineQty}
          onEditLine={onEditLine}
          setPendingDelete={setPendingDelete}
          deleteLineMutation={deleteLineMutation}
          totalQty={totalQty}
          totalWeight={totalWeight}
          totalAmount={totalAmount}
        />
      )}
    </div>
  );
}

function renderBadge(proforma: Proforma) {
  return (
    <Badge variant="outline" className="shrink-0 text-xs" data-testid={`badge-proforma-destination-${proforma.id}`}>
      {proforma.destination ? (
        <FactorySalesMessage k="factory-sales.destination" params={{ destination: String(proforma.destination) }} />
      ) : (
        <FactorySalesMessage k="factory-sales.destinationNotLinked" />
      )}
    </Badge>
  );
}

function summarizeProforma(detailProforma: { lines: ProformaLine[] } | undefined, proforma: Proforma) {
  const displayLines = detailProforma?.lines ?? [];
  const totalQty = detailProforma ? displayLines.reduce((s, l) => s + l.quantity, 0) : Number(proforma.totalQty || 0);
  const totalWeight = detailProforma
    ? displayLines.reduce((s, l) => s + l.quantity * parseFloat(l.weightPerBaleKg || "0"), 0)
    : Number(proforma.totalWeightKg || 0);
  const totalAmount = detailProforma
    ? displayLines.reduce((s, l) => s + l.quantity * effectivePricePerBale(l), 0)
    : Number(proforma.totalAmount || 0);
  return { displayLines, totalQty, totalWeight, totalAmount };
}

function ActiveSection({ proforma }: { proforma: Proforma }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Badge
      className="border-transparent bg-success-soft text-success-soft-foreground shrink-0 rounded-full border-success-soft-border px-2.5 text-white no-default-hover-elevate no-default-active-elevate"
      data-testid={`badge-active-${proforma.id}`}
    >
      {t("factory-sales.active")}
    </Badge>
  );
}
