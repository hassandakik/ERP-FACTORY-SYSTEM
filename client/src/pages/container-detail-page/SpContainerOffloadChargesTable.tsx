import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { StockReportColumnControls, useStockReportColumnMenus } from "@/pages/stock-ledger/stockReportColumnMenus";
// Extracted from ./SpContainerDetailView.tsx
import { CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SpContainerDetail } from "@/pages/containers/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

export function SpContainerOffloadChargesTable({ spc }: { spc: SpContainerDetail }) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const fmt2 = useDisplayUsdFormatter();
  const menus = useStockReportColumnMenus(
    spc.offloadCharges ?? [],
    [
      { id: "type", label: "Type", kind: "text", value: (charge) => charge.chargeType?.replace(/_/g, " ") ?? null },
      { id: "description", label: "Description", kind: "text", value: (charge) => charge.description },
      { id: "amount", label: "Amount", kind: "number", value: (charge) => charge.amountUsd },
    ],
    JSON.stringify([spc.id, spc.offload?.id]),
    "sp-offload-charges"
  );
  return (
    <CardContent className="p-0">
      <StockReportColumnControls menus={menus} />
      {(spc.offloadCharges ?? []).length > 0 ? (
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              <TableHead>{menus.render("type", "desktop")}</TableHead>
              <TableHead>{menus.render("description", "desktop")}</TableHead>
              <TableHead className="text-end">{menus.render("amount", "desktop")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {menus.filteredRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                  {t("container-detail-page.noChargesMatchColumn")}
                </TableCell>
              </TableRow>
            )}
            {menus.filteredRows.map((charge) => (
              <TableRow key={charge.id}>
                <TableCell className="text-sm capitalize">{charge.chargeType?.replace(/_/g, " ") ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{charge.description || "—"}</TableCell>
                <TableCell className="text-end text-sm tabular-nums font-medium">{fmt2(charge.amountUsd)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground">{t("container-detail-page.noChargesRecorded")}</p>
      )}
    </CardContent>
  );
}
