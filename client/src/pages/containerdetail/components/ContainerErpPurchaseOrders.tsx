// Extracted from ./ContainerDetailErpView.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Trash2, Edit } from "lucide-react";
import { useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";
import { containerPoItemColumns } from "./containerPoItemColumnHeaders";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

type ErpPurchaseOrder = ContainerErpView["alphabetizedPos"][number];

function PurchaseOrderActions({
  m,
  v,
  po,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  po: ErpPurchaseOrder;
}) {
  const { t } = useModuleTranslation(containersCatalog);
  if ((m.isPropertiesContainer && !m.linkedTrade) || !m.canChangeExistingRecords) return null;
  if (m.linkedTrade && v.container.status !== "OTW") return null;
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() =>
          m.setLocation(`${m.backUrl.startsWith("/properties") ? "/properties" : ""}/purchase-orders/${po.id}/edit`)
        }
        aria-label={t("containers.edit")}
        data-testid={`button-edit-po-${po.id}`}
      >
        <Edit className="h-4 w-4" />
      </Button>
      {!m.linkedTrade && (
        <Button
          variant="ghost"
          size="icon"
          onClick={voidAsync(() => m.handleDeletePO(po.id, po.poNumber))}
          disabled={m.deletePOMutation.isPending}
          aria-label={t("containers.delete")}
          data-testid={`button-delete-po-${po.id}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </>
  );
}

export function ContainerErpPurchaseOrders({ m, v }: { m: ContainerDetailErpViewModel; v: ContainerErpView }) {
  const { t } = useModuleTranslation(containersCatalog);
  const { selectedCompany } = useCompany();
  const lines = useMemo(
    () => v.alphabetizedPos.flatMap((po) => po.items.map((item) => ({ po, item }))),
    [v.alphabetizedPos]
  );
  const rules = useToolbarColumnRules(
    lines,
    containerPoItemColumns,
    `container-po-items:${selectedCompany?.id ?? "none"}:${v.container.id}`,
    "container-po-items",
    "Container item column filters"
  );
  const shownItems = new Set(rules.filteredRows.map((row) => row.item));
  // Without rules every PO stays, including one with no lines.
  const shownPos = rules.active
    ? v.alphabetizedPos
        .map((po) => ({ ...po, items: po.items.filter((item) => shownItems.has(item)) }))
        .filter((po) => po.items.length > 0)
    : v.alphabetizedPos;
  return (
    <>
      {rules.controls}
      {rules.noMatches && (
        <div className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">
          {t("containers.noItemsMatchColumn")}
        </div>
      )}
      {v.pos.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
          {t("containers.noPurchaseOrders")}
        </div>
      ) : (
        <div className="space-y-4">
          {shownPos.map((po) => (
            <div key={po.id} className="rounded-lg border bg-card overflow-hidden">
              {/* PO header bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 bg-muted/40 border-b">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-sm" data-testid={`text-po-${po.poNumber}`}>
                    {po.poNumber}
                  </span>
                  <span className="text-xs text-muted-foreground">{po.currency}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold tabular-nums">{m.formatAmount(po.itemsTotal)}</span>
                  <PurchaseOrderActions m={m} v={v} po={po} />
                </div>
              </div>

              {/* Items table — desktop */}
              <div className="hidden md:block">
                <Table mobileLayout="cards">
                  <ItemNameTableHeader />
                  <TableBody>
                    {po.items.map((item) => (
                      <TableRow key={item.id} data-testid={`row-item-${item.id}`} className="text-sm">
                        <TableCell className="font-medium py-2">{item.itemName}</TableCell>
                        <TableCell className="text-end tabular-nums py-2 text-muted-foreground">
                          {v.fmtQty(item.quantity)}
                        </TableCell>
                        <TableCell className="text-end tabular-nums py-2 text-muted-foreground">
                          {m.formatAmount(item.rate)}
                        </TableCell>
                        <TableCell className="text-end tabular-nums py-2 font-semibold">
                          {m.formatAmount(item.lineTotal)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Items — mobile */}
              <div className="md:hidden divide-y">
                {po.items.map((item) => (
                  <div key={item.id} className="px-4 py-3 text-sm" data-testid={`row-item-${item.id}`}>
                    <p className="font-medium mb-1.5">{item.itemName}</p>
                    <div className="grid grid-cols-2 gap-2 text-muted-foreground text-xs min-[400px]:grid-cols-3">
                      <div>
                        <span className="block">{t("containers.qty")}</span>
                        <span className="font-mono font-medium text-foreground">{v.fmtQty(item.quantity)}</span>
                      </div>
                      <div>
                        <span className="block">{t("containers.rate")}</span>
                        <span className="font-mono font-medium text-foreground">{m.formatAmount(item.rate)}</span>
                      </div>
                      <div>
                        <span className="block">{t("containers.total")}</span>
                        <span className="font-mono font-semibold text-foreground">
                          {m.formatAmount(item.lineTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function ItemNameTableHeader() {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {t("containers.itemName")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {t("containers.qty")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {t("containers.rate")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {t("containers.total")}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
