// Extracted from ./PropertyRentalUnitsTable.tsx
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/StatusBadge";
import { TableCell } from "@/components/ui/table";
import type { Unit } from "./property-rental/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export function PropertyRentalTenantCell({ u }: { u: Unit }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <TableCell>
      {u.contract ? (
        <span className="font-medium flex items-center gap-1.5 flex-wrap">
          {u.contract.tenantName}
          {u.contract.isInternal && <Badge className="text-xs">{t("property-rental.internal")}</Badge>}
          {u.isInternalLeaseProjection && (
            <Badge className="text-xs">
              {u.sourceModule === "ERP" ? t("property-rental.erpReference") : t("property-rental.factoryReference")}
            </Badge>
          )}
          {u.isShared && !u.isInternalLeaseProjection && (
            <Badge
              className="border-transparent bg-info-soft text-info-soft-foreground text-xs"
              title={
                u.ownerCompanyName
                  ? t("property-rental.from", { ownerCompanyName: String(u.ownerCompanyName) })
                  : undefined
              }
            >
              {t("property-rental.shared")}
            </Badge>
          )}
        </span>
      ) : (
        <StatusBadge status="vacant" />
      )}
    </TableCell>
  );
}
