// Extracted from ./PropertyRentalUnitsTable.tsx
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/StatusBadge";
import { TableCell } from "@/components/ui/table";
import type { Unit } from "./property-rental/types";

export function PropertyRentalTenantCell({ u }: { u: Unit }) {
  return (
    <TableCell>
      {u.contract ? (
        <span className="font-medium flex items-center gap-1.5 flex-wrap">
          {u.contract.tenantName}
          {u.contract.isInternal && <Badge className="text-xs">Internal</Badge>}
          {u.isInternalLeaseProjection && (
            <Badge className="text-xs">{u.sourceModule === "ERP" ? "ERP reference" : "Factory reference"}</Badge>
          )}
          {u.isShared && !u.isInternalLeaseProjection && (
            <Badge
              className="border-transparent bg-info-soft text-info-soft-foreground text-xs"
              title={u.ownerCompanyName ? `From: ${u.ownerCompanyName}` : undefined}
            >
              Shared
            </Badge>
          )}
        </span>
      ) : (
        <StatusBadge status="vacant" />
      )}
    </TableCell>
  );
}
