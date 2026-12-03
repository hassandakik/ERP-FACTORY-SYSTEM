/**
 * REF SAC Factory POS service (server/services/factory/refSacPos.ts) against
 * PostgreSQL. Every case runs inside one rolled-back transaction with all
 * database access routed to it, so the service's own transactions become
 * savepoints and nothing persists.
 *
 * Covered: the online/role/company/location scope gate; lookup of an available
 * sack and each refusal (missing, voided, sold, unsupported currency or price,
 * barcode collision); locking sacks for a sale and refusing a changed product
 * or price; claiming a sack exactly once; and reversing a sale only when its
 * recorded items and the sacks linked to it agree.
 */
import { afterEach, describe, expect, it } from "vitest";

import { db } from "../server/db";
import {
  assertRefSacPosScope,
  claimRefSacForSaleTx,
  lockRefSacSaleReversalTx,
  lockRefSacsForSaleTx,
  lookupRefSacForPos,
  releaseRefSacSaleTx,
} from "../server/services/factory/refSacPos";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";
import { conflict, withWorld } from "./helpers/refSacPosWorld";

afterEach(() => {
  delete process.env.FACTORY_EDGE_MODE;
});

describe("REF SAC POS scope gate", () => {
  const base = {
    userId: "u",
    companyId: 7,
    role: "Admin",
    posViewOnly: false,
    assignedLocationId: null,
  } as ActiveCompanyPermissionContext;

  it("returns the requested location for an authorized seller", () => {
    expect(assertRefSacPosScope(base, "7", "12")).toBe(12);
    expect(assertRefSacPosScope({ ...base, assignedLocationId: 12 }, 7, 12)).toBe(12);
  });

  it("refuses on the LAN edge, read-only roles, a changed company and an unauthorized location", () => {
    process.env.FACTORY_EDGE_MODE = "lan";
    expect(() => assertRefSacPosScope(base, 7, 12)).toThrow(/online factory database/);
    delete process.env.FACTORY_EDGE_MODE;
    expect(() => assertRefSacPosScope({ ...base, posViewOnly: true }, 7, 12)).toThrow(/cannot sell/);
    expect(() => assertRefSacPosScope({ ...base, role: "View Only" }, 7, 12)).toThrow(/cannot sell/);
    expect(() => assertRefSacPosScope(base, 8, 12)).toThrow(/company changed/);
    for (const location of ["0", "abc", 1.5]) {
      expect(() => assertRefSacPosScope(base, 7, location)).toThrow(/authorized factory location/);
    }
    expect(() => assertRefSacPosScope({ ...base, assignedLocationId: 13 }, 7, 12)).toThrow(
      /authorized factory location/
    );
  });
});

describe("REF SAC POS lookup", () => {
  it("returns an available sack and refuses missing, voided, sold and unsupported sacks", async () => {
    await withWorld(async (w) => {
      const ok = await w.sack("80.5");
      const found = await lookupRefSacForPos(w.ctx, w.ctx.companyId, w.locationId, ok.ref);
      expect(found).toMatchObject({
        referenceNumber: ok.ref,
        productId: w.productId,
        productName: "Cream",
        articleCode: "CRM",
        sellingPrice: "80.50",
        currencyCode: "USD",
      });

      await expect(lookupRefSacForPos(w.ctx, w.ctx.companyId, w.locationId, "REFSAC-999999")).rejects.toMatchObject({
        statusCode: 404,
      });
      const voided = await w.sack();
      await w.client.query(`UPDATE factory_ref_sacs SET voided_at = now(), voided_by = 'test' WHERE id = $1`, [
        voided.id,
      ]);
      await expect(lookupRefSacForPos(w.ctx, w.ctx.companyId, w.locationId, voided.ref)).rejects.toMatchObject(
        conflict(/voided/)
      );
      const sold = await w.sack();
      await w.sell(sold);
      await expect(lookupRefSacForPos(w.ctx, w.ctx.companyId, w.locationId, sold.ref)).rejects.toMatchObject(
        conflict(/already sold/)
      );
      const euro = await w.sack("80", "EUR");
      await expect(lookupRefSacForPos(w.ctx, w.ctx.companyId, w.locationId, euro.ref)).rejects.toMatchObject(
        conflict(/price is not supported/)
      );
      const huge = await w.sack("1000000000.00");
      await expect(lookupRefSacForPos(w.ctx, w.ctx.companyId, w.locationId, huge.ref)).rejects.toMatchObject(
        conflict(/price is not supported/)
      );
    });
  });

  it("refuses a reference that also names an ordinary factory barcode", async () => {
    await withWorld(async (w) => {
      const s = await w.sack();
      // Migration 0026 refuses new ordinary codes in the REF SAC namespace, so
      // plant a pre-migration product the way historical data can hold one.
      await w.client.query("SET LOCAL session_replication_role = replica");
      await w.client.query(`INSERT INTO factory_bale_products (company_id, code, name) VALUES ($1, $2, 'Clash')`, [
        w.ctx.companyId,
        s.ref,
      ]);
      await w.client.query("SET LOCAL session_replication_role = origin");
      await expect(lookupRefSacForPos(w.ctx, w.ctx.companyId, w.locationId, s.ref)).rejects.toMatchObject(
        conflict(/conflicts with an existing factory barcode/)
      );
    });
  });
});

describe("REF SAC POS sale and reversal", () => {
  it("locks sacks for a sale and refuses a missing sack or a changed product or price", async () => {
    await withWorld(async (w) => {
      const a = await w.sack("80");
      await db.transaction(async (tx) => {
        expect(await lockRefSacsForSaleTx(tx, w.ctx, w.locationId, [], [])).toEqual(new Map());
        const locked = await lockRefSacsForSaleTx(
          tx,
          w.ctx,
          w.locationId,
          [a.ref],
          [
            { productId: w.productId, unitPrice: "5" },
            { refSacReference: a.ref, productId: w.productId, unitPrice: "80.00" },
          ]
        );
        expect([...locked.keys()]).toEqual([a.ref]);
        await expect(lockRefSacsForSaleTx(tx, w.ctx, w.locationId, [a.ref, "REFSAC-999998"], [])).rejects.toMatchObject(
          { statusCode: 404 }
        );
        await expect(
          lockRefSacsForSaleTx(
            tx,
            w.ctx,
            w.locationId,
            [a.ref],
            [{ refSacReference: a.ref, productId: w.productId + 1, unitPrice: "80" }]
          )
        ).rejects.toMatchObject(conflict(/product or price changed/));
        await expect(
          lockRefSacsForSaleTx(
            tx,
            w.ctx,
            w.locationId,
            [a.ref],
            [{ refSacReference: a.ref, productId: w.productId, unitPrice: "79.99" }]
          )
        ).rejects.toMatchObject(conflict(/product or price changed/));
      });
      expect(await w.soldTo(a.id)).toBeNull();
    });
  });

  it("claims a sack once, then reverses the voided sale and releases it", async () => {
    await withWorld(async (w) => {
      const a = await w.sack();
      const saleId = await w.sale(
        [a],
        [
          { productId: w.productId, quantity: 3 },
          { productId: null, quantity: 9 },
        ]
      );
      await db.transaction(async (tx) => {
        const [row] = [
          ...(
            await lockRefSacsForSaleTx(
              tx,
              w.ctx,
              w.locationId,
              [a.ref],
              [{ refSacReference: a.ref, productId: w.productId, unitPrice: "80" }]
            )
          ).values(),
        ];
        await claimRefSacForSaleTx(tx, w.ctx.companyId, saleId, row);
        await expect(claimRefSacForSaleTx(tx, w.ctx.companyId, saleId, row)).rejects.toMatchObject(
          conflict(/no longer available/)
        );
      });
      expect(await w.soldTo(a.id)).toBe(saleId);

      // Ordinary lines count toward the bale total only when they name a product.
      const locked = await db.transaction((tx) => lockRefSacSaleReversalTx(tx, w.ctx.companyId, saleId));
      expect(locked).toEqual({ sacks: [{ id: a.id, reference: a.ref }], ordinaryBaleCount: 3 });
      await w.client.query(`UPDATE factory_pos_sales SET status = 'VOIDED' WHERE id = $1`, [saleId]);
      await expect(
        db.transaction((tx) =>
          releaseRefSacSaleTx(tx, w.ctx, saleId, [...locked.sacks, { id: 2147480000, reference: "REFSAC-1" }], "tester")
        )
      ).rejects.toMatchObject(conflict(/links changed during reversal/));
      expect(await w.soldTo(a.id)).toBe(saleId);

      await db.transaction((tx) => releaseRefSacSaleTx(tx, w.ctx, saleId, locked.sacks, "tester"));
      expect(await w.soldTo(a.id)).toBeNull();
      const audit = await w.client.query(
        `SELECT action FROM audit_log WHERE company_id = $1 AND table_name = 'factory_pos_sales' AND record_id = $2`,
        [w.ctx.companyId, saleId]
      );
      expect(audit.rows.map((r) => r.action)).toEqual(["reverse"]);
    });
  });

  it("refuses to reverse when the sale's items and its linked sacks disagree", async () => {
    await withWorld(async (w) => {
      const reverse = (saleId: number) => db.transaction((tx) => lockRefSacSaleReversalTx(tx, w.ctx.companyId, saleId));
      await expect(reverse(await w.sale([], [{ productId: w.productId, quantity: 1 }]))).rejects.toMatchObject(
        conflict(/history is incomplete/)
      );
      const unlinked = await w.sack();
      await expect(reverse(await w.sale([unlinked]))).rejects.toMatchObject(
        conflict(/do not match the recorded stock/)
      );
      expect(await w.soldTo(unlinked.id)).toBeNull();
      // A sack sold through one sale cannot be reversed through another sale that only names it.
      const sold = await w.sack();
      await w.sell(sold);
      await expect(reverse(await w.sale([sold]))).rejects.toMatchObject(conflict(/do not match the recorded stock/));
    });
  });
});
