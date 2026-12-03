/**
 * Reviewed HADI rental unlink (server/services/rental/hadiRentalUnlinkService.ts).
 *
 * The preview reports every evidence refusal as canApply=false instead of
 * throwing; apply re-checks the plan hash under locks, copies the history to
 * HADI as non-posting rows and only detaches the source contracts. Every case
 * runs inside one rolled-back transaction (see tests/helpers/hadiUnlinkWorld).
 */
import { describe, expect, it } from "vitest";

import { withRolledBackPool } from "./helpers/routedPoolClient";
import { seedHadiUnlinkWorld, type HadiUnlinkWorld } from "./helpers/hadiUnlinkWorld";
import {
  applyHadiRentalUnlink,
  previewHadiRentalUnlink,
  RentalUnlinkConflict,
} from "../server/services/rental/hadiRentalUnlinkService";
import { HADI_UNLINK_CONTRACT_IDS } from "../server/services/rental/hadiRentalUnlinkPolicy";

const actor = { userId: "hadi-unlink-test", username: "hadi-unlink-test" };
const ids = [...HADI_UNLINK_CONTRACT_IDS];

async function hadiErpCopies(world: HadiUnlinkWorld) {
  const [row] = await world.q<{ units: string; contracts: string; payments: string }>(
    `SELECT (SELECT COUNT(*) FROM property_units WHERE company_id = 1 AND unit_number LIKE $1)::text AS units,
            (SELECT COUNT(*) FROM property_contracts WHERE company_id = 1 AND tenant_name LIKE $1)::text AS contracts,
            (SELECT COUNT(*) FROM property_payments WHERE company_id = 1 AND posting_status = 'HISTORICAL'
               AND payment_group_id LIKE 'UNLINK-HISTORY:' || $2 || ':%')::text AS payments`,
    [`${world.tag}%`, String(world.paymentId)]
  );
  return { units: Number(row.units), contracts: Number(row.contracts), payments: Number(row.payments) };
}

async function linkedSources(world: HadiUnlinkWorld) {
  const rows = await world.q<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM property_contracts WHERE id = ANY($1::int[]) AND linked_company_id = 1`,
    [ids]
  );
  return Number(rows[0].n);
}

async function refusal(world: HadiUnlinkWorld, mutate: string, params: unknown[] = []) {
  await world.q(mutate, params);
  const preview = await previewHadiRentalUnlink(1);
  expect(preview.canApply).toBe(false);
  expect(preview.contracts).toEqual([]);
  return (preview as { reason: string }).reason;
}

describe("HADI rental unlink guards", () => {
  it("refuses any company other than HADI before reading or writing", async () => {
    await expect(previewHadiRentalUnlink(13)).rejects.toBeInstanceOf(RentalUnlinkConflict);
    const apply = applyHadiRentalUnlink(13, "x".repeat(64), actor);
    await expect(apply).rejects.toMatchObject({
      status: 409,
      message: "Only HADI L'SHI can detach these reviewed rentals.",
    });
  });

  it("previews a fully evidenced plan with per-contract totals", async () => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      const preview = await previewHadiRentalUnlink(1);
      expect(preview.canApply).toBe(true);
      if (!preview.canApply) return;
      expect(preview.asOf).toBe(world.asOf);
      expect(preview.planHash).toMatch(/^[0-9a-f]{64}$/);
      expect(preview.contracts.map((c) => c.contractId)).toEqual(ids);
      expect(preview.contracts[0]).toMatchObject({ expected: "100.00", paid: "100.00", outstanding: "0.00" });
      expect(preview.contracts[1]).toMatchObject({ expected: "100.00", paid: "0.00", outstanding: "100.00" });
    });
  });

  it.each([
    [
      "a contract is no longer linked",
      `UPDATE property_contracts SET linked_company_id = NULL WHERE id = 30`,
      /not all active and linked/,
    ],
    ["a guarantee was added", `UPDATE property_contracts SET guarantee_amount = 50 WHERE id = 7`, /guarantee changed/],
    [
      "the lease is in another currency",
      `UPDATE property_contracts SET currency = 'EUR' WHERE id = 8`,
      /currency or guarantee/,
    ],
    [
      "a due month is missing",
      `DELETE FROM property_monthly_ledger WHERE contract_id = 29`,
      /Missing or future rental months/,
    ],
    [
      "a month used the advance account",
      `UPDATE property_monthly_ledger SET used_advance_account = TRUE WHERE contract_id = 7`,
      /partial\/prepaid/,
    ],
    [
      "a month is part paid",
      `UPDATE property_monthly_ledger SET paid_amount = 40 WHERE contract_id = 2`,
      /partial\/prepaid/,
    ],
    [
      "a payment is a guarantee",
      `UPDATE property_payments SET notes = '[Guarantee] deposit' WHERE contract_id = 2`,
      /guarantee, future or unallocated payment/,
    ],
    [
      "a payment lost its month",
      `UPDATE property_payments SET ledger_row_id = NULL WHERE contract_id = 2`,
      /unallocated payment/,
    ],
    [
      "a payment lost its voucher",
      `UPDATE property_payments SET voucher_id = NULL WHERE contract_id = 2`,
      /payment voucher evidence changed/,
    ],
    [
      "the receipt voucher was deleted",
      `UPDATE vouchers SET deleted_at = now() WHERE voucher_type = 'Receipt' AND id = (SELECT voucher_id FROM property_payments WHERE contract_id = 2)`,
      /payment voucher evidence changed/,
    ],
    [
      "an ERP payment is not a reviewed legacy receipt",
      `UPDATE property_payments SET module = 'ERP' WHERE contract_id = 2`,
      /payment voucher evidence changed/,
    ],
    [
      "the payment has no cash account",
      `UPDATE property_payments SET cash_account_id = NULL WHERE contract_id = 2`,
      /payment voucher evidence changed/,
    ],
    [
      "an accrual was removed",
      `UPDATE property_monthly_ledger SET accrual_voucher_id = NULL WHERE contract_id = 8`,
      /tenant accrual evidence changed/,
    ],
    [
      "a paid month's accrual was deleted",
      `UPDATE vouchers SET deleted_at = now() WHERE id = (SELECT accrual_voucher_id FROM property_monthly_ledger WHERE contract_id = 2)`,
      /tenant accrual evidence changed/,
    ],
    [
      "an unpaid accrual is not a journal",
      `UPDATE vouchers SET voucher_type = 'Payment' WHERE id = (SELECT accrual_voucher_id FROM property_monthly_ledger WHERE contract_id = 7)`,
      /original HADI payable evidence/,
    ],
    [
      "an unpaid accrual lost its expense narration",
      `UPDATE voucher_entries SET narration = 'edited' WHERE ledger_account_id = 1007 AND voucher_id = (SELECT accrual_voucher_id FROM property_monthly_ledger WHERE contract_id = 29)`,
      /original HADI payable evidence/,
    ],
  ])("reports canApply=false when %s", async (_label, mutate, reason) => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      expect(await refusal(world, mutate)).toMatch(reason);
    });
  });

  it("refuses when HADI already has a shop with the unit number", async () => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      const reason = await refusal(
        world,
        `INSERT INTO property_units (company_id, module, unit_number, unit_type, location_group)
         VALUES (1, 'ERP', lower($1), 'SHOP', 'Main')`,
        [` ${world.contracts[2].unitNumber} `]
      );
      expect(reason).toBe(`A destination shop already has this unit number: ${world.contracts[2].unitNumber}`);
    });
  });

  it("refuses when unpaid months sharing one accrual exceed its payable credit", async () => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      const [a, b] = [world.contracts[1], world.contracts[2]];
      const narration = `Rent accrual - ${b.unitNumber} - ${String(world.month).padStart(2, "0")}/${world.year}`;
      // Each month alone still shows its expense and a 100.00 payable credit.
      await world.q(
        `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
         VALUES (1, $1, 1007, '100.00', '0', $2)`,
        [a.accrualId, narration]
      );
      const reason = await refusal(world, `UPDATE property_monthly_ledger SET accrual_voucher_id = $1 WHERE id = $2`, [
        a.accrualId,
        b.monthId,
      ]);
      expect(reason).toBe("Unpaid rental months exceed the original payable voucher credit.");
    });
  });
});

describe("applyHadiRentalUnlink", () => {
  it("refuses a stale plan hash and writes nothing", async () => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      await expect(applyHadiRentalUnlink(1, "0".repeat(64), actor)).rejects.toThrow(
        "Rental history changed after review. Refresh the unlink preview."
      );
      expect(await hadiErpCopies(world)).toEqual({ units: 0, contracts: 0, payments: 0 });
      expect(await linkedSources(world)).toBe(5);
    });
  });

  it("refuses at apply time when the evidence broke after the preview", async () => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      const preview = await previewHadiRentalUnlink(1);
      if (!preview.canApply) throw new Error(preview.reason);
      await world.q(`UPDATE property_contracts SET status = 'ENDED' WHERE id = 8`);
      await expect(applyHadiRentalUnlink(1, preview.planHash, actor)).rejects.toBeInstanceOf(RentalUnlinkConflict);
      expect(await hadiErpCopies(world)).toEqual({ units: 0, contracts: 0, payments: 0 });
    });
  });

  it("copies history to HADI as non-posting rows and detaches only the source links", async () => {
    await withRolledBackPool(async (client) => {
      const world = await seedHadiUnlinkWorld(client);
      const preview = await previewHadiRentalUnlink(1);
      if (!preview.canApply) throw new Error(preview.reason);

      const result = await applyHadiRentalUnlink(1, preview.planHash, actor);

      expect(result.ok).toBe(true);
      expect(result.created.map((c) => c.sourceContractId)).toEqual(ids);
      expect(await hadiErpCopies(world)).toEqual({ units: 5, contracts: 5, payments: 1 });
      expect(await linkedSources(world)).toBe(0);
      const [copy] = await world.q(
        `SELECT p.voucher_id, p.cash_account_id, p.amount::text, p.payment_group_id, m.accrual_voucher_id,
                c.linked_company_id, u.unit_type, u.module
           FROM property_payments p
           JOIN property_monthly_ledger m ON m.id = p.ledger_row_id
           JOIN property_contracts c ON c.id = p.contract_id
           JOIN property_units u ON u.id = p.unit_id
          WHERE p.contract_id = $1`,
        [result.created[0].contractId]
      );
      expect(copy).toMatchObject({
        voucher_id: null,
        cash_account_id: null,
        amount: "100.00",
        payment_group_id: `UNLINK-HISTORY:${world.paymentId}:${world.receiptVoucherId}`,
        accrual_voucher_id: world.contracts[0].accrualId,
        linked_company_id: null,
        unit_type: "SHOP",
        module: "ERP",
      });
      const docs = await world.q(`SELECT 1 FROM property_unit_documents WHERE company_id = 1 AND unit_id = $1`, [
        result.created[0].unitId,
      ]);
      expect(docs).toHaveLength(1);
      const audits = await world.q<{ company_id: number }>(
        `SELECT company_id FROM audit_log WHERE table_name = 'property_contracts' AND user_id = $1 ORDER BY id`,
        [actor.userId]
      );
      expect(audits.map((a) => a.company_id)).toEqual([1, 13, 1, 13, 1, 13, 1, 13, 1, 13]);
      // The original posted receipt is untouched.
      const [source] = await world.q(`SELECT voucher_id, posting_status FROM property_payments WHERE id = $1`, [
        world.paymentId,
      ]);
      expect(source).toEqual({ voucher_id: world.receiptVoucherId, posting_status: "POSTED" });
    });
  });
});
