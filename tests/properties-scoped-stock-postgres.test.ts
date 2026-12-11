import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { intercompanyAuditEvents, stockItemCodeAliases, stockItems } from "@shared/schema";
import { db } from "../server/db";
import { sourceStockIds } from "../server/services/intercompany/payment-core/applyHistoricalOtwStockMetadata";
import { historicalStockAssignments } from "../server/services/intercompany/payment-core/historicalOtwStockMapping";
import { planScopedHistoricalStock } from "../server/services/intercompany/payment-core/planScopedHistoricalStock";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";

describe("historical scoped stock persistence on PostgreSQL", () => {
  it("writes two zero-opening items with exact source proofs, no scan alias, and rolls them all back", async () => {
    await withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const properties = w.sourceCompanyId;
      const companyA = w.destinationCompanyId;
      const companyB = await w.company("CS", "erp");
      const code = w.tag + "-DUPCODE";
      const original = [
        { companyId: companyA, name: "Original cotton" },
        { companyId: companyB, name: "Original wool" },
      ];
      const stockCatalog = await Promise.all(
        original.map(async ({ companyId, name }) => ({
          id: await w.one("INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,$3,'BALE') RETURNING id", [
            companyId,
            code,
            name,
          ]),
          companyId,
          name,
          code,
          uom: "BALE",
          active: true,
          deletedAt: null,
        }))
      );
      const documents = {
        stockCatalog,
        stockAliases: stockCatalog.map((item) => ({
          companyId: item.companyId,
          stockItemId: item.id,
          aliasCode: w.tag + "-DUPALIAS",
        })),
        lines: stockCatalog.map((item, idx) => ({
          line: { id: idx + 1, poId: idx + 1, stockItemId: item.id, itemName: item.name },
        })),
      };
      const assignments = stockCatalog.flatMap((item, idx) =>
        historicalStockAssignments(documents, idx + 1, item.companyId, properties, new Map(), true)
      );
      const replacements = [...planScopedHistoricalStock(documents, properties, assignments).values()];
      expect(replacements).toHaveLength(2);
      const scope = createTenantDatabaseScope(properties, [companyA, companyB], "authorized-companies");
      const rollbackFixture = new Error("rollback scoped stock fixture");
      let itemIds: number[] = [];
      await expect(
        runWithDatabaseScopeRuntimeContext(scope, () =>
          db.transaction(async (tx) => {
            await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','off',true),
              set_config('app.current_company_id',${String(properties)},true),
              set_config('app.authorized_company_ids',${scope.authorizedCompanyIds.join(",")},true)`);
            const cache = {
              created: new Map<string, number>(),
              groups: new Map<string, number>(),
              aliases: new Map<string, number>(),
            };
            const created = await sourceStockIds(tx, replacements, properties, cache);
            itemIds = [...created.values()];
            expect(new Set(itemIds).size).toBe(2);
            expect(await sourceStockIds(tx, replacements, properties, cache)).toEqual(created);
            for (const [idx, originalItem] of stockCatalog.entries()) {
              const [item] = await tx.select().from(stockItems).where(eq(stockItems.id, itemIds[idx]));
              expect(item).toMatchObject({ companyId: properties, name: originalItem.name, uom: "BALE" });
              expect([item.openingQty, item.openingRate, item.openingValue].map(Number)).toEqual([0, 0, 0]);
              expect(
                await tx.select().from(stockItemCodeAliases).where(eq(stockItemCodeAliases.stockItemId, item.id))
              ).toEqual([]);
              const proofs = await tx
                .select()
                .from(intercompanyAuditEvents)
                .where(
                  and(
                    eq(intercompanyAuditEvents.sourceCompanyId, properties),
                    eq(
                      intercompanyAuditEvents.eventKey,
                      `properties-historical-stock:v1:${properties}:${originalItem.companyId}:${originalItem.id}`
                    )
                  )
                );
              expect(proofs).toHaveLength(1);
              expect(proofs[0].payload).toMatchObject({
                propertiesStockItemId: item.id,
                original: { code, aliases: [w.tag + "-DUPALIAS"], name: originalItem.name },
              });
            }
            throw rollbackFixture;
          })
        )
      ).rejects.toBe(rollbackFixture);
      for (const id of itemIds) {
        expect(await w.q("SELECT id FROM stock_items WHERE id=$1", [id])).toEqual([]);
      }
      expect(
        await w.q("SELECT id FROM intercompany_audit_events WHERE source_company_id=$1 AND event_type=$2", [
          properties,
          "properties-historical-stock-source-identity",
        ])
      ).toEqual([]);
    });
  });
});
