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
import { ContainerErpFigures, NoContainerCharges } from "./ContainerErpFigures";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { ContainerSoldCard, LinkedReceivedCostCard } from "./ContainerDetailErpSections";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export type Model = ReturnType<typeof useContainerDetailModel>;
export function ContainerDetailErpView({ model }: { model: Model }) {
  const { t } = useModuleTranslation(containersCatalog);
  const m = useContainerDetailErpViewModel({ model });
  // Defensive guard: by this point isSupplierPartner is false (handled above) and the
  // earlier `!containerData && !isSupplierPartner` check already returned if missing,
  // but TS can't infer that across the two branches — this re-confirms it for display only.
  if (!m.containerData) return null;

  const containerData = m.containerData;
  const v = deriveContainerErpView({ containerData, m });

  return (
    <div className="space-y-4">
      {/* ── Page header ── */}
      <ContainerErpHeader m={m} v={v} containerData={m.containerData} />

      {m.containerSale && <ContainerSoldCard m={m} containerSale={m.containerSale} />}
      <ContainerErpFigures m={m} v={v} />

      <div className={cn("grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]", BLUE_HEAD_CLASS)}>
        <section className="min-w-0 space-y-3" aria-label={t("containers.purchaseOrders")}>
          <ContainerErpPurchaseOrders m={m} v={v} />
        </section>
        {v.charges.length > 0 ? <ContainerErpChargesTable m={m} v={v} /> : <NoContainerCharges />}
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
    <div className={cn(SURFACE_CLASS, "overflow-x-auto")}>
      <div className="px-4 py-3">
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
      <MobileCardsTable className="w-full text-sm">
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
              <td className="px-4 py-2.5">{c.chargeType}</td>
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
          <tr className="border-t bg-muted/60">
            <td className="px-4 py-2.5 font-semibold">{uiLabel("totalCharges")}</td>
            <td className="px-4 py-2.5 text-end tabular-nums font-semibold">{m.formatAmount(v.chargesTotal)}</td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}
