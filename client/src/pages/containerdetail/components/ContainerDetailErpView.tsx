import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OffloadDialog } from "@/components/OffloadDialog";
import { ContainerDetailDialog1 } from "./ContainerDetailDialog1";
import { ContainerDetailPriceImportDialog } from "./ContainerDetailPriceImportDialog";
import type { useContainerDetailModel } from "../useContainerDetailModel";
import { Link } from "wouter";
import { ContainerDetailFreightDialog } from "./ContainerDetailFreightDialog";
import { useContainerDetailErpViewModel, deriveContainerErpView } from "./ContainerDetailErpViewModel";
import { ContainerErpSellDialog } from "./ContainerErpSellDialog";
import { ContainerErpPurchaseOrders } from "./ContainerErpPurchaseOrders";
import { ContainerErpHeader } from "./ContainerErpHeader";
import { ContainerSoldCard, LinkedReceivedCostCard, ContainerUploadDocDialog } from "./ContainerDetailErpSections";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export type Model = ReturnType<typeof useContainerDetailModel>;
export function ContainerDetailErpView({ model }: { model: Model }) {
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
          {v.pos.reduce((sum: number, po) => sum + po.items.length, 0)} items in {v.pos.length} PO(s)
        </p>
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-1">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{uiLabel("grandTotal")}</p>
        <p className="text-2xl font-bold tabular-nums" data-testid="text-grand-total">
          {m.formatAmount(v.grandTotal)}
        </p>
        {v.chargesTotal > 0 && (
          <p className="text-xs text-muted-foreground">
            Including {m.formatAmount(Math.abs(v.chargesTotal))} in charges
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
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide px-0.5">Purchase Orders</h2>
      </div>
      <ContainerErpPurchaseOrders m={m} v={v} />

      {v.charges.length > 0 && <ContainerErpChargesTable m={m} v={v} />}

      <div className="rounded-lg border bg-card p-4 space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Summary</p>
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">{uiLabel("itemsTotal")}</span>
            <span className="tabular-nums font-medium">{m.formatAmount(v.itemsTotal)}</span>
          </div>
          {v.chargesTotal !== 0 && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Charges Total</span>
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
      {m.isPropertiesContainer && m.linkedTrade && (
        <p className="text-sm text-muted-foreground">
          For shared invoices or linked receipt management,{" "}
          <Link href="/properties/intercompany-lifecycle" className="underline">
            open intercompany management
          </Link>
          .
        </p>
      )}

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

      <ContainerUploadDocDialog m={m} />

      <ContainerDetailFreightDialog model={model} isPropertiesContainer={m.isPropertiesContainer} />

      <ContainerDetailDialog1 model={model} />
      <ConfirmDialog
        open={!!m.pendingDelete}
        onOpenChange={(open) => {
          if (!open) m.setPendingDelete(null);
        }}
        onConfirm={() => {
          m.pendingDelete?.();
          m.setPendingDelete(null);
        }}
        title="ARE YOU SURE YOU WANT TO DELETE THIS?"
        description="This action cannot be undone."
        confirmText="Delete"
        tone="destructive"
      />

      <ContainerDetailPriceImportDialog model={model} />
    </div>
  );
}

function ContainerErpChargesTable({
  m,
  v,
}: {
  m: ReturnType<typeof useContainerDetailErpViewModel>;
  v: ReturnType<typeof deriveContainerErpView>;
}) {
  const menus = useStockReportColumnMenus<{ chargeType: string; amount: string }>(
    v.charges,
    [
      { id: "type", label: "Misc Type", kind: "text", value: (row) => row.chargeType },
      { id: "amount", label: "Amount", kind: "number", value: (row) => parseFloat(row.amount || "0") },
    ],
    JSON.stringify([m.containerId, m.isPropertiesContainer]),
    "erp-extra-charges"
  );
  return (
    <div className="rounded-lg border bg-card overflow-x-auto">
      <div className="px-4 py-3 bg-muted/40 border-b">
        <p className="text-sm font-semibold">Extra Charges</p>
      </div>
      <StockReportColumnControls menus={menus} allSurfaces />
      <MobileCardsTable className="w-full text-sm min-w-[360px]">
        <thead>
          <tr className="border-b">
            <th className="text-start px-4 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Misc Type
            </th>
            <th className="text-end px-4 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {uiLabel("amount")}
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
                No matching charges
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
