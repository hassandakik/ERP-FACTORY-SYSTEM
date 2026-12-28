/**
 * A seller's own pages that read the buyer company's purchase of the same
 * container, while the database session runs as erp_app, the restricted
 * runtime role.
 */
import { expect, it } from "vitest";

import { readVerificationDestinationCodes } from "../server/services/container-loaded-items/readVerificationDestinationCodes";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { getActiveContainers, getAllContainers } from "../server/storage/containers-store/containers";
import { rowInserter } from "./helpers/insertRow";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";

it("shows the seller that its container was received, and compares it with the buyer's codes", () =>
  withRolledBackPool(async (client) => {
    const w = await createIntercompanyTradeWorld(client, { separateSourceStock: true });
    const insert = rowInserter(w.one);
    const trade = await w.trade();
    await receiveLinkedTrade(
      {
        tradeId: trade.tradeId,
        expectedVersion: 1,
        requestKey: `seller-receipt-${w.tag}`,
        postingDate: "2026-06-20",
        locationId: await insert("locations", { company_id: w.destinationCompanyId, code: `${w.tag}Y`, name: "Yard" }),
        inventoryAccountId: await insert("ledger_accounts", {
          company_id: w.destinationCompanyId,
          code: "INVENTORY",
          name: "Inventory",
          account_type: "Asset",
        }),
        arrivalEvidence: "Signed gate pass",
        reason: "Container arrived",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
      },
      w.identity(w.destinationCompanyId)
    );
    const rename = (code: string, lineId: number) =>
      w.q("UPDATE stock_items SET code = $1 WHERE id = (SELECT stock_item_id FROM po_line_items WHERE id = $2)", [
        code,
        lineId,
      ]);
    await rename("EG12-LSHI", trade.sourceLineId);
    await rename("SHIRT", trade.destinationLineId);
    const outsider = await w.company("OUT", "erp");
    await w.q("SET LOCAL ROLE erp_app");

    const as = <T>(companyId: number, work: () => Promise<T>) =>
      runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), work);
    const lists: ((companyId: number) => Promise<object[]>)[] = [getAllContainers, getActiveContainers];
    for (const list of lists) {
      const rows = await as(w.sourceCompanyId, () => list(w.sourceCompanyId));
      expect(rows).toContainEqual(
        expect.objectContaining({ id: trade.containerId, status: "OFFLOADED", offloadDate: "2026-06-20" })
      );
      expect(await as(outsider, () => list(outsider))).toEqual([]);
    }
    // The buyer filed the item under another code, so the code derived from the seller's does not hold.
    const codes = await as(w.sourceCompanyId, () =>
      readVerificationDestinationCodes(trade.containerId, w.sourceCompanyId, w.destinationCompanyId, [
        { barcode: "EG12-LSHI" },
      ])
    );
    expect([...codes]).toEqual([]);
  }));
