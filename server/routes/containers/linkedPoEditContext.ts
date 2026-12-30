import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { linkedEditFreightContext } from "../../services/containers/purchaseOrderLinkedEdit";
import { linkedRowsCoverEveryLine } from "./purchaseOrderDetailCharges";
import type { EditIdentity } from "../../services/intercompany/tradeSyncLoadTradeTx";
type ContextArgs = {
  trade: { id: number; version: number; originKind: string; receivedId: number | null };
  freightContext: Awaited<ReturnType<typeof linkedEditFreightContext>>;
  source: boolean;
  rows: { lineLinkId: number; localLineId: number }[];
  linkCount: number;
  localCount: number;
  po: { companyId: number; status: string };
  container: { status: string } | undefined;
  identity: EditIdentity;
};
export function buildLinkedPoEditContext({
  trade,
  freightContext,
  source,
  rows,
  linkCount,
  localCount,
  po,
  container,
  identity,
}: ContextArgs) {
  return {
    tradeId: trade.id,
    version: trade.version,
    originKind: trade.originKind,
    freightContext,
    additionAllowed: trade.originKind === "excel" && source && rows.length === linkCount,
    additionalCarrierFreightAllowed:
      source &&
      trade.originKind === "historical-po" &&
      hasRolePermission(identity.actorRole, "company.owner_or_developer"),
    editable:
      po.companyId === identity.initiatingCompanyId &&
      container?.status === "OTW" &&
      po.status === "Open" &&
      trade.receivedId === null &&
      linkedRowsCoverEveryLine(rows, linkCount, localCount),
    rows,
  };
}
