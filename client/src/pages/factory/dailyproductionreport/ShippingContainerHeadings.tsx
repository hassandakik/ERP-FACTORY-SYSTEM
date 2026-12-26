// Extracted from ./FactoryShippingContainersTable.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { INV_LEFT, stickyHeadBase } from "../factoryshippingcontainers/utils";
import type { FactoryShippingContainersModel } from "./FactoryShippingContainersModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

export function ShippingContainerHeadings({ m }: { m: FactoryShippingContainersModel }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <TableHeader className="sticky top-0 z-20">
      <TableRow className="bg-muted/90 hover:bg-muted/90 dark:bg-muted dark:hover:bg-muted">
        {renderShippingIdentity(m)}
        {m.colVis.finalized && (
          <TableHead className="text-xs min-w-[90px]">{t("factory-production.finalized")}</TableHead>
        )}
        {m.colVis.shippingCo && (
          <TableHead className="text-xs min-w-[110px]">{t("factory-production.shippingCo")}</TableHead>
        )}
        {m.colVis.documents && (
          <TableHead className="text-xs min-w-[90px]">{t("factory-production.documents")}</TableHead>
        )}
        {m.colVis.containerCost && (
          <TableHead className="text-xs min-w-[100px]">{t("factory-production.containerCost2")}</TableHead>
        )}
        {m.colVis.ciNumber && <TableHead className="text-xs min-w-[100px]">{t("factory-production.ciNo")}</TableHead>}
        {m.colVis.note && <TableHead className="text-xs min-w-[110px]">{t("factory-production.note")}</TableHead>}
        {m.colVis.anything && (
          <TableHead className="text-xs min-w-[150px]">{t("factory-production.anything")}</TableHead>
        )}
        {m.colVis.whatsapp && (
          <TableHead className="text-xs min-w-[90px]">{t("factory-production.whatsapp")}</TableHead>
        )}
        {m.colVis.done && <TableHead className="text-xs min-w-[80px]">{t("factory-production.done")}</TableHead>}
      </TableRow>
    </TableHeader>
  );
}

function renderShippingIdentity(m: FactoryShippingContainersModel) {
  return (
    <>
      {m.colVis.orderDate && (
        <TableHead className="text-xs w-20 min-w-[80px]">
          <FactoryProductionMessage k="factory-production.orderDate" />
        </TableHead>
      )}
      {m.colVis.invoiceNumber && (
        <TableHead
          className={cn(stickyHeadBase, "shipping-sticky")}
          style={{ left: INV_LEFT, minWidth: "130px", width: "130px" }}
        >
          <FactoryProductionMessage k="factory-production.invoice" />
        </TableHead>
      )}
      {m.colVis.clientName && (
        <TableHead
          className={cn(stickyHeadBase, "shipping-sticky")}
          style={{ left: m.clientLeft, minWidth: "144px", width: "144px" }}
        >
          <FactoryProductionMessage k="factory-production.client" />
        </TableHead>
      )}
      {m.colVis.status && (
        <TableHead className="text-xs w-24 min-w-[96px]">
          <FactoryProductionMessage k="factory-production.status" />
        </TableHead>
      )}
      {m.colVis.containerNumber && (
        <TableHead
          className={cn(stickyHeadBase, "shipping-sticky")}
          style={{ left: m.containerLeft, minWidth: "120px", width: "120px" }}
        >
          <FactoryProductionMessage k="factory-production.container" />
        </TableHead>
      )}
      {m.colVis.destination && (
        <TableHead className="text-xs min-w-[120px]">
          <FactoryProductionMessage k="factory-production.destination" />
        </TableHead>
      )}
      {m.colVis.eta && <TableHead className="text-xs min-w-[100px]">ETA</TableHead>}
      {m.colVis.arrived && (
        <TableHead className="text-xs min-w-[90px]">
          <FactoryProductionMessage k="factory-production.arrived2" />
        </TableHead>
      )}
    </>
  );
}
