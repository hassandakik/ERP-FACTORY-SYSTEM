// Extracted from ./PropertyRentalUnitsTable.tsx
import { Badge } from "@/components/ui/badge";
import { UserRound } from "lucide-react";
import type { Unit } from "./property-rental/types";

export function PropertyRentalUnitsTableSection3({ u, isFactoryShopTable }: { u: Unit; isFactoryShopTable: boolean }) {
  return (
    <td className="px-3 py-2">
      {u.contract ? (
        <span className="font-medium flex items-center gap-1.5 flex-wrap">
          {isFactoryShopTable && (
            <UserRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          {u.contract.tenantName}
          {u.contract.isInternal && <Badge className="text-xs bg-violet-600 text-white">Internal</Badge>}
          {u.isInternalLeaseProjection && (
            <Badge className="text-xs bg-violet-600 text-white">
              {u.sourceModule === "ERP" ? "ERP reference" : "Factory reference"}
            </Badge>
          )}
          {u.isShared && !u.isInternalLeaseProjection && (
            <Badge
              className="text-xs bg-sky-600 text-white"
              title={u.ownerCompanyName ? `From: ${u.ownerCompanyName}` : undefined}
            >
              Shared
            </Badge>
          )}
        </span>
      ) : (
        <Badge variant="secondary" className="text-xs">
          Vacant
        </Badge>
      )}
    </td>
  );
}
