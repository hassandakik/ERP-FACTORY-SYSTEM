/**
 * Rolled-back world for the REF SAC Factory POS service tests: a factory
 * company with a yard, a product and a master bale, plus builders for sacks
 * and REF SAC sales. Every query runs on the routed client, so nothing persists.
 */
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { expect } from "vitest";

import type { ActiveCompanyPermissionContext } from "../../server/services/security/activeCompanyPermissionContext";
import { withRolledBackPool } from "./routedPoolClient";

export interface World {
  client: PoolClient;
  ctx: ActiveCompanyPermissionContext;
  locationId: number;
  productId: number;
  /** Insert a sack and return its id and reference. */
  sack: (price?: string, currency?: string) => Promise<{ id: number; ref: string }>;
  /** A completed REF SAC sale whose lines snapshot the given sacks, plus ordinary lines. */
  sale: (sacks: { ref: string }[], ordinary?: { productId: number | null; quantity: number }[]) => Promise<number>;
  /** Sell a sack through a matching sale, as checkout does. */
  sell: (sack: { id: number; ref: string }) => Promise<number>;
  soldTo: (sackId: number) => Promise<number | null>;
}

export const conflict = (message: string | RegExp) => ({ statusCode: 409, message: expect.stringMatching(message) });

export async function withWorld(work: (w: World) => Promise<void>) {
  await withRolledBackPool(async (client) => {
    const first = <T>(result: { rows: T[] }): T => result.rows[0];
    const tag = randomUUID().slice(0, 8);
    const companyId = first(
      await client.query(
        `INSERT INTO companies (code, name, company_type) VALUES ($1, 'REF SAC POS', 'factory') RETURNING id`,
        [`RSP${tag}`]
      )
    ).id;
    const locationId = first(
      await client.query(`INSERT INTO locations (company_id, code, name) VALUES ($1, 'Y', 'Yard') RETURNING id`, [
        companyId,
      ])
    ).id;
    const productId = first(
      await client.query(
        `INSERT INTO factory_bale_products (company_id, code, name) VALUES ($1, 'CRM', 'Cream') RETURNING id`,
        [companyId]
      )
    ).id;
    const master = first(
      await client.query(
        `INSERT INTO factory_master_bales (company_id, product_id, location_id, original_weight_kg, business_date, created_by)
       VALUES ($1, $2, $3, 100, '2026-11-28', 'test') RETURNING id`,
        [companyId, productId, locationId]
      )
    ).id;
    const ctx: ActiveCompanyPermissionContext = {
      userId: "test",
      companyId,
      role: "Admin",
      developerBypass: false,
      assignedLocationId: null,
      cashAccountId: null,
      posStation: null,
      canSellNegativeStock: false,
      posViewOnly: false,
      daybookEditDays: 0,
      canAccessCustomers: true,
      canDeleteRecords: true,
    };
    let saleSeq = 0;
    const sale: World["sale"] = async (sacks, ordinary = []) => {
      saleSeq += 1;
      const saleId = first(
        await client.query(
          `INSERT INTO factory_pos_sales (company_id, sale_number, tx_date, location_id, total_amount, currency_code, has_ref_sacs, status)
         VALUES ($1, $2, '2026-11-28', $3, 0, 'USD', true, 'COMPLETED') RETURNING id`,
          [companyId, `FPOS-${tag}-${saleSeq}`, locationId]
        )
      ).id;
      for (const { ref } of sacks) {
        await client.query(
          `INSERT INTO factory_pos_sale_items (company_id, sale_id, product_id, product_name, quantity, unit_price, total_amount,
             currency_code, ref_sac_reference, ref_sac_weight_kg)
           SELECT $1, $2, $3, 'Cream', 1, s.selling_price, s.selling_price, 'USD', s.reference_number, s.weight_kg
             FROM factory_ref_sacs s WHERE s.company_id = $1 AND s.reference_number = $4`,
          [companyId, saleId, productId, ref]
        );
      }
      for (const line of ordinary) {
        await client.query(
          `INSERT INTO factory_pos_sale_items (company_id, sale_id, product_id, product_name, quantity, unit_price, total_amount, currency_code)
           VALUES ($1, $2, $3, 'Bale', $4, 1, 1, 'USD')`,
          [companyId, saleId, line.productId, line.quantity]
        );
      }
      return saleId;
    };
    await work({
      client,
      ctx,
      locationId,
      productId,
      sale,
      sack: async (price = "80", currency = "USD") => {
        const row = first(
          await client.query(
            `INSERT INTO factory_ref_sacs (company_id, master_bale_id, weight_kg, selling_price, currency_code, created_by)
           VALUES ($1, $2, 20, $3::numeric, $4, 'test') RETURNING id, reference_number`,
            [companyId, master, price, currency]
          )
        );
        return { id: row.id, ref: row.reference_number };
      },
      sell: async (sack) => {
        const saleId = await sale([sack]);
        await client.query(`UPDATE factory_ref_sacs SET sold_sale_id = $2 WHERE id = $1`, [sack.id, saleId]);
        return saleId;
      },
      soldTo: async (sackId) =>
        first(await client.query(`SELECT sold_sale_id FROM factory_ref_sacs WHERE id = $1`, [sackId])).sold_sale_id,
    });
  });
}
