import { expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft } from "../server/services/retail/retailSackIntakeDraft";
import { changeSackContents } from "../server/services/retail/change-sack-contents/changeSackContents";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import { previewSackSubmission } from "../server/services/retail/planSackSubmission";
import { readPendingSackControl } from "../server/services/retail/readPendingSackControl";

it("persists two uploads totalling 5,001 distinct catalog lines and replays each file without adding rows or another payable", () =>
  withFactoryWorld(async (w) => {
    await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
    const supplierId = await w.one(
      "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Supplier','') RETURNING id",
      [w.companyId, w.tag + "SUP"]
    );
    const draft = await saveSackIntakeDraft(w.companyId, w.userId, {
      sourceType: "external",
      idempotencyKey: w.tag + "-large-receipt",
      supplierId,
      locationId: w.locationId,
      sackReference: "Bulk sack",
      invoiceReference: "Bulk invoice",
      invoiceDate: await companyBusinessDate(w.companyId),
      currency: "USD",
      totalCost: "200",
      exchangeRate: "1",
    });
    await confirmSackIntake(
      w.companyId,
      draft.operationId,
      { userId: w.userId },
      { expectedVersion: 0, confirmNewPayable: true }
    );
    const item = (n: number) => ({ name: "Item " + n, category: "Clothes", quantity: 1, sellingPrice: 5 });
    const upload = (input: unknown) => changeSackContents(w.companyId, draft.operationId, w.userId, input);
    const first = {
      kind: "append",
      source: "excel",
      expectedVersion: 1,
      requestId: w.tag + "-first",
      fileDigest: "a".repeat(64),
      lines: Array.from({ length: 5000 }, (_, i) => item(i)),
    };
    const second = {
      kind: "append",
      source: "excel",
      expectedVersion: 2,
      requestId: w.tag + "-second",
      fileDigest: "b".repeat(64),
      lines: [item(5000)],
    };
    await expect(upload(first)).resolves.toMatchObject({ version: 2, preview: { itemRows: 5000 } });
    await expect(upload(second)).resolves.toMatchObject({ version: 3, preview: { itemRows: 5001, quantity: 5001 } });
    await expect(upload(first)).resolves.toMatchObject({ version: 2, replayed: true });
    await expect(upload(second)).resolves.toMatchObject({ version: 3, replayed: true });
    await expect(
      upload({ ...second, expectedVersion: 3, requestId: w.tag + "-renamed", fileDigest: "c".repeat(64) })
    ).rejects.toThrow(/already imported/);
    const review = await previewSackSubmission(w.companyId, draft.operationId);
    expect(review).toMatchObject({ quantity: 5001, baseTotal: "200.000000", ledgerValue: "200.00" });
    expect(review.allocation.lines.map((line) => line.rowNumber)).toEqual(
      Array.from({ length: 5001 }, (_, i) => i + 2)
    );
    expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
      pendingSacks: 1,
      expected: "200.00",
      ledger: "200.00",
      reconciled: true,
    });
    expect(
      await w.q("SELECT COUNT(*)::int n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId])
    ).toEqual([{ n: 0 }]);
  }));
