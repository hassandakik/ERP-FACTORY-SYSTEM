import { db } from "../../db";
import { readHistoricalFreightContext } from "../../services/intercompany/historicalFreightAccount";
import { withTradeScope, assertTradeAccess } from "../../services/intercompany/tradeSync";

type EditIdentity = Parameters<typeof assertTradeAccess>[1];

/**
 * The historical freight context of a linked PO, read only for a historical-po
 * trade viewed from the PO's own (initiating) company; null otherwise.
 */
export async function linkedEditFreightContext(input: {
  trade: { id: number; originKind: string; sourceCompanyId: number; destinationCompanyId: number };
  po: { companyId: number; containerId: number };
  identity: EditIdentity;
}) {
  const { trade, po, identity } = input;
  let freightContext = null;
  if (trade.originKind === "historical-po" && po.companyId === identity.initiatingCompanyId) {
    await assertTradeAccess(trade.id, identity);
    freightContext = await withTradeScope(identity, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
      readHistoricalFreightContext(
        db,
        { tradeId: trade.id, containerId: po.containerId, propertiesId: trade.sourceCompanyId },
        true
      )
    );
  }
  return freightContext;
}
