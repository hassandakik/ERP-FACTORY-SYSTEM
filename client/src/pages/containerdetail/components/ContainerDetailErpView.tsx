import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { FilteredNote, MobileFilters } from "@/pages/stock-ledger/columnFilterParts";
import { useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { OffloadDialog } from "@/components/OffloadDialog";
import { ContainerDetailPriceImportDialog } from "./ContainerDetailPriceImportDialog";
import type { useContainerDetailModel } from "../useContainerDetailModel";
import { Link } from "wouter";
import { LinkedContainerChargePanel } from "../LinkedContainerChargePanel";
import { useContainerDetailErpViewModel, deriveContainerErpView } from "./ContainerDetailErpViewModel";
import { ContainerErpSellDialog } from "./ContainerErpSellDialog";
import { ContainerErpPurchaseOrders } from "./ContainerErpPurchaseOrders";
import { ContainerErpHeader } from "./ContainerErpHeader";
import { ContainerSoldCard, LinkedReceivedCostCard } from "./ContainerDetailErpSections";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export type Model = ReturnType<typeof useContainerDetailModel>;
export function ContainerDetailErpView({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  const m = useContainerDetailErpViewModel({ model });
  // Defensive guard: by this point isSupplierPartner is false (handled above) and the
  // earlier `!containerData && !isSupplierPartner` check already returned if missing,
  // but TS can't infer that across the two branches — this re-confirms it for display only.
  if (!m.containerData) return null;

  const containerData = m.containerData;
  const v = deriveContainerErpView({ containerData, m });

  const renderContainerSummary = () => (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div className="rounded-lg border bg-card p-4 space-y-1">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{uiLabel("supplier")}</p>
        <p className="text-base font-semibold leading-tight" data-testid="text-supplier">
          {v.supplier ? v.supplier.legalName : "—"}
        </p>
        {v.supplier && <p className="text-xs text-muted-foreground">{v.supplier.code}</p>}
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-1">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{uiLabel("itemsTotal")}</p>
        <p className="text-2xl font-bold tabular-nums" data-testid="text-items-total">
          {m.formatAmount(v.itemsTotal)}
        </p>
        <p className="text-xs text-muted-foreground">
          {v.pos.reduce((sum: number, po) => sum + po.items.length, 0)}{" "}
          {tNode("containers.itemsPoS", { count: v.pos.length })}
        </p>
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-1">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{uiLabel("grandTotal")}</p>
        <p className="text-2xl font-bold tabular-nums" data-testid="text-grand-total">
          {m.formatAmount(v.grandTotal)}
        </p>
        {v.chargesTotal > 0 && (
          <p className="text-xs text-muted-foreground">
            {tNode("containers.includingCharges", { abs: m.formatAmount(Math.abs(v.chargesTotal)) })}
          </p>
        )}
      </div>
    </div>
  );
  return (
    <div className="space-y-5">
      {/* ── Page header ── */}
      <ContainerErpHeader m={m} v={v} containerData={m.containerData} />

      {m.containerSale && <ContainerSoldCard m={m} containerSale={m.containerSale} />}
      {renderContainerSummary()}

      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide px-0.5">
          {t("containers.purchaseOrders")}
        </h2>
      </div>
      <ContainerErpPurchaseOrders m={m} v={v} />

      {v.charges.length > 0 && <ContainerErpChargesTable m={m} v={v} />}

      <div className="rounded-lg border bg-card p-4 space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("containers.summary")}</p>
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">{uiLabel("itemsTotal")}</span>
            <span className="tabular-nums font-medium">{m.formatAmount(v.itemsTotal)}</span>
          </div>
          {v.chargesTotal !== 0 && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("containers.chargesTotal")}</span>
              <span className="tabular-nums font-medium">{m.formatAmount(v.chargesTotal)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-muted-foreground">{uiLabel("totalQty")}</span>
            <span className="tabular-nums font-medium">{v.fmtQty(v.totalBales)}</span>
          </div>
          <div className="flex justify-between pt-2 border-t font-bold">
            <span>{uiLabel("grandTotal")}</span>
            <span className="tabular-nums text-base">{m.formatAmount(v.grandTotal)}</span>
          </div>
        </div>
      </div>

      {m.linkedTrade?.destinationView &&
        m.linkedTrade.received &&
        Number(m.linkedTrade.received.localChargeTotal ?? 0) > 0 && (
          <LinkedReceivedCostCard m={m} v={v} received={m.linkedTrade.received} />
        )}
      {m.isPropertiesContainer && m.linkedTrade && !m.linkedTrade.destinationView && (
        <LinkedContainerChargePanel containerId={Number(m.containerId)} />
      )}

      {m.isPropertiesContainer && m.linkedTrade && <SharedInvoicesLinkedNote />}

      {!m.isPropertiesContainer && (
        <OffloadDialog
          open={m.showOffloadDialog}
          onOpenChange={m.setShowOffloadDialog}
          containerId={parseInt(m.containerId ?? "")}
          containerNumber={v.container.containerNumber}
          totalBales={v.totalBales}
          linkedTrade={containerData.linkedTrade?.destinationView ? containerData.linkedTrade : undefined}
        />
      )}

      <ContainerErpSellDialog m={m} v={v} />

      <DeleteConfirmDialog
        open={!!m.pendingDelete}
        onOpenChange={(open) => {
          if (!open) m.setPendingDelete(null);
        }}
        onConfirm={() => {
          m.pendingDelete?.();
          m.setPendingDelete(null);
        }}
      />

      <ContainerDetailPriceImportDialog model={model} />
    </div>
  );
}

function SharedInvoicesLinkedNote() {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  return (
    <p className="text-sm text-muted-foreground">
      {tNode("containers.sharedInvoicesLinked", {
        link: (
          <Link href="/properties/intercompany-lifecycle" className="underline">
            {t("containers.openIntercompany")}
          </Link>
        ),
      })}
    </p>
  );
}

function ContainerErpChargesTable({
  m,
  v,
}: {
  m: ReturnType<typeof useContainerDetailErpViewModel>;
  v: ReturnType<typeof deriveContainerErpView>;
}) {
  const { t } = useModuleTranslation(containersCatalog);
  const menus = useStockReportColumnMenus<{ chargeType: string; amount: string }>(
    v.charges,
    [
      { id: "type", label: t("containers.miscType"), kind: "text", value: (row) => row.chargeType },
      { id: "amount", label: t("containers.amount"), kind: "number", value: (row) => parseFloat(row.amount || "0") },
    ],
    JSON.stringify([m.containerId, m.isPropertiesContainer]),
    "erp-extra-charges"
  );
  return (
    <div className="rounded-lg border bg-card overflow-x-auto">
      <div className="px-4 py-3 bg-muted/40 border-b">
        <p className="text-sm font-semibold">{t("containers.extraCharges")}</p>
      </div>
      <MobileFilters testId="erp-extra-charges-filters">
        {menus.fields.map((field) => menus.render(field, "mobile"))}
      </MobileFilters>
      {menus.active && (
        <FilteredNote
          shown={menus.filteredRows.length}
          total={menus.total}
          clear={menus.clear}
          testId="erp-extra-charges-filtered"
        />
      )}
      <MobileCardsTable className="w-full text-sm min-w-[360px]">
        <thead>
          <tr className="border-b">
            <th className="text-start px-4 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {menus.render("type", "desktop")}
            </th>
            <th className="text-end px-4 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {menus.render("amount", "desktop")}
            </th>
          </tr>
        </thead>
        <tbody>
          {menus.filteredRows.map((c, i: number) => (
            <tr key={i} className="border-t first:border-t-0">
              <td className="px-4 py-2.5 text-muted-foreground">{c.chargeType}</td>
              <td className="px-4 py-2.5 text-end tabular-nums font-medium">
                {m.formatAmount(parseFloat(c.amount || "0"))}
              </td>
            </tr>
          ))}
          {menus.filteredRows.length === 0 && (
            <tr>
              <td colSpan={2} className="text-center text-muted-foreground py-3">
                {t("containers.noMatchingCharges")}
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t bg-muted/20">
            <td className="px-4 py-2.5 font-semibold">{uiLabel("totalCharges")}</td>
            <td className="px-4 py-2.5 text-end tabular-nums font-semibold">{m.formatAmount(v.chargesTotal)}</td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}
