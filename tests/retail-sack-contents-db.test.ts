import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft, getSackIntake } from "../server/services/retail/retailSackIntakeDraft";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import {
  changeSackContents,
  sackContentChangeSchema,
} from "../server/services/retail/change-sack-contents/changeSackContents";

const item = (name: string, quantity: number) => ({
  name,
  quantity,
  category: "Clothing",
  brand: "Other / No Brand",
  size: "One Size",
  color: "Default",
  sellingPrice: 5,
  sku: "",
  barcode: "",
  imageUrls: [],
});

describe("Phase 3 sack contents", () => {
  it("rejects unknown cost overrides and invalid quantity", () => {
    const change = {
      kind: "append",
      source: "manual",
      expectedVersion: 0,
      requestId: "phase3-request-1",
      lines: [item("Top", 1)],
    };
    expect(sackContentChangeSchema.safeParse(change).success).toBe(true);
    expect(
      sackContentChangeSchema.safeParse({ ...change, lines: [{ ...item("Top", 1), costPrice: 0.01 }] }).success
    ).toBe(false);
    expect(sackContentChangeSchema.safeParse({ ...change, lines: [item("Top", 0)] }).success).toBe(false);
    expect(sackContentChangeSchema.safeParse({ ...change, lines: [item("Top", 1.2)] }).success).toBe(false);
  });
  it("appends and edits without changing the payable or recycling line identity", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const invoiceDate = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
      const draft = await saveSackIntakeDraft(w.companyId, w.userId, {
        sourceType: "external",
        idempotencyKey: w.tag + "-sack",
        supplierId,
        locationId: w.locationId,
        sackReference: w.tag + "-B",
        invoiceReference: w.tag + "-INV",
        invoiceDate,
        currency: "USD",
        totalCost: "200",
        exchangeRate: "1",
      });
      const send = (raw: unknown) => changeSackContents(w.companyId, draft.operationId, w.userId, raw);
      const manual = {
        kind: "append",
        source: "manual",
        expectedVersion: 0,
        requestId: w.tag + "-manual",
        lines: [item("Shirt", 150)],
      };
      const first = await send(manual);
      expect(first).toMatchObject({ version: 1, preview: { itemRows: 1, quantity: 150 } });
      expect(await send(manual)).toMatchObject({ version: 1, replayed: true });
      await expect(send({ ...manual, lines: [item("Shirt", 151)] })).rejects.toThrow(/different sack contents/);
      const file = {
        kind: "append",
        source: "excel",
        expectedVersion: 1,
        requestId: w.tag + "-excel",
        fileDigest: "a".repeat(64),
        lines: [item("Trouser", 50)],
      };
      expect(await send(file)).toMatchObject({
        version: 2,
        preview: { quantity: 200, baseTotal: "200.000000", averageCost: "1.000000" },
      });
      expect(await send(file)).toMatchObject({ version: 2, replayed: true });
      await expect(send({ ...file, expectedVersion: 2, requestId: w.tag + "-duplicate" })).rejects.toThrow(
        /already imported/
      );
      await expect(
        send({ ...file, fileDigest: "b".repeat(64), expectedVersion: 2, requestId: w.tag + "-same-rows" })
      ).rejects.toThrow(/already imported/);
      await expect(
        send({ kind: "edit", expectedVersion: 1, requestId: w.tag + "-stale", rowNumber: 2, line: item("Shirt", 100) })
      ).rejects.toThrow(/changed/);
      await expect(
        send({
          kind: "append",
          source: "manual",
          expectedVersion: 2,
          requestId: w.tag + "-duplicate-variant",
          lines: [item("Shirt", 1)],
        })
      ).rejects.toThrow(/Duplicate/);
      await expect(
        send({
          kind: "append",
          source: "manual",
          expectedVersion: 2,
          requestId: w.tag + "-bad-photo",
          lines: [{ ...item("Other", 1), imageUrls: ["/api/retail/media/2147483647"] }],
        })
      ).rejects.toThrow(/photo/);
      const actor = { userId: w.userId };
      const confirmed = await confirmSackIntake(w.companyId, draft.operationId, actor, {
        expectedVersion: 2,
        confirmNewPayable: true,
      });
      expect(confirmed).toMatchObject({
        status: "pending",
        version: 3,
        contents: [
          { rowNumber: 2, quantity: 150 },
          { rowNumber: 3, quantity: 50 },
        ],
      });
      if (!("voucherId" in confirmed)) throw new Error("Confirmed sack intake did not return a voucher");
      const voucher = confirmed.voucherId;
      expect(voucher).not.toBeNull();
      expect(
        await send({
          kind: "edit",
          expectedVersion: 3,
          requestId: w.tag + "-edit",
          rowNumber: 2,
          line: item("Shirt", 100),
        })
      ).toMatchObject({ version: 4, preview: { quantity: 150, averageCost: "1.333333" } });
      await send({ kind: "remove", expectedVersion: 4, requestId: w.tag + "-remove", rowNumber: 3 });
      await send({
        kind: "append",
        source: "manual",
        expectedVersion: 5,
        requestId: w.tag + "-new",
        lines: [item("Jacket", 100)],
      });
      expect(await getSackIntake(w.companyId, draft.operationId)).toMatchObject({
        voucherId: voucher,
        version: 6,
        contents: [
          { rowNumber: 2, quantity: 100 },
          { rowNumber: 4, quantity: 100 },
        ],
        contentsPreview: { quantity: 200, averageCost: "1.000000" },
      });
      expect(
        (
          await w.q("SELECT count(*)::int n FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
            w.companyId,
            `RETAIL-SACK-${draft.operationId}`,
          ])
        )[0].n
      ).toBe(1);
      expect(
        (
          await w.q(
            "SELECT COALESCE(sum(e.credit_amount-e.debit_amount),0)::text AS total FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL",
            [w.companyId, supplierId]
          )
        )[0].total
      ).toBe("200.00");
      expect(
        (await w.q("SELECT count(*)::int n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].n
      ).toBe(0);
      expect((await w.q("SELECT count(*)::int n FROM retail_products WHERE company_id=$1", [w.companyId]))[0].n).toBe(
        0
      );
      const foreign = await w.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'retail','USD') RETURNING id",
        [w.tag + "X"]
      );
      await expect(
        changeSackContents(foreign, draft.operationId, w.userId, {
          kind: "remove",
          expectedVersion: 6,
          requestId: w.tag + "-foreign",
          rowNumber: 2,
        })
      ).rejects.toThrow(/not found/);
    }));
});
