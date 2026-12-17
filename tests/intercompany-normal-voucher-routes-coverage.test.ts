/**
 * Normal Payment/Receipt interception for configured intercompany accounts
 * (server/routes/vouchers/normalIntercompanyVoucherRoutes.ts) over real HTTP
 * inside one rolled-back transaction: preview (unmatched, matched, refused),
 * the paired posting refusals (missing schema, unmatched explicit mirror,
 * offline LAN primary, draft, entry count, mirror details, request identity),
 * a successful mirrored receipt and its replay, and the edit guards (immutable
 * paired vouchers, linked accounts, other company's voucher).
 */
import type { PoolClient } from "pg";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

const toggles = vi.hoisted(() => ({ lanPrimary: false, policyTable: true }));
vi.mock("../server/edge/posOutbox", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/edge/posOutbox")>()),
  isPhase9LanPrimary: () => toggles.lanPrimary,
}));
vi.mock("../server/lib/intercompanyTradeAvailability", async (importOriginal) => {
  const real = await importOriginal<typeof import("../server/lib/intercompanyTradeAvailability")>();
  return {
    ...real,
    hasIntercompanyVoucherPoliciesTable: async () =>
      toggles.policyTable ? real.hasIntercompanyVoucherPoliciesTable() : false,
  };
});

import { withRolledBackPool } from "./helpers/routedPoolClient";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";

const PASSWORD = "ic-voucher-pass-123";
let loginSeq = 0;

afterEach(() => {
  toggles.lanPrimary = false;
  toggles.policyTable = true;
});

type Ctx = IntercompanyTradeWorld & {
  agent: ReturnType<typeof request.agent>;
  bankId: number;
  counterpartCashId: number;
};

async function signIn(world: IntercompanyTradeWorld, userId: string, companyId: number) {
  const bcrypt = await import("bcryptjs");
  const [user] = await world.q<{ username: string }>(
    `UPDATE users SET password = $2 WHERE id = $1 RETURNING username`,
    [userId, await bcrypt.hash(PASSWORD, 4)]
  );
  const agent = request.agent(await rolledBackApp());
  loginSeq += 1;
  const login = await agent
    .post("/api/auth/login")
    .set("X-Forwarded-For", `10.77.${(loginSeq >> 8) & 255}.${loginSeq & 255}`)
    .send({ username: user.username, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login failed: ${login.status} ${login.text}`);
  const set = await agent.post("/api/auth/set-company").send({ companyId });
  if (set.status !== 200) throw new Error(`set-company failed: ${set.status} ${set.text}`);
  return agent;
}

function inWorld(work: (ctx: Ctx) => Promise<void>) {
  return withRolledBackPool(async (client: PoolClient) => {
    const world = await createIntercompanyTradeWorld(client);
    const bankId = await world.one(
      `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, active)
       VALUES ($1, $2, 'Main', 'Bank', '001', TRUE) RETURNING id`,
      [world.sourceCompanyId, `${world.tag}BK`]
    );
    const counterpartCashId = await world.ledger(world.destinationCompanyId, "CASH", "Cash");
    const agent = await signIn(world, world.userId, world.sourceCompanyId);
    await work({ ...world, agent, bankId, counterpartCashId });
  });
}

const receipt = (ctx: Ctx, extra: Record<string, unknown> = {}) => ({
  voucherType: "Receipt",
  voucherDate: "2026-06-15",
  paymentAccountType: "bank",
  paymentAccountId: ctx.bankId,
  entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "40.00" }],
  ...extra,
});
const mirror = (ctx: Ctx) => ({
  counterpartCashAccount: { type: "cash", id: ctx.counterpartCashId },
  transferReference: "TRF-778899",
  confirmationEvidence: "Bank statement line 12",
  reason: "Rent settlement",
  confirmedBoth: true,
});

describe("local ERP supplier vouchers", () => {
  it("creates and edits a mixed supplier and transport expense voucher without posting a Properties counterpart", () =>
    inWorld(async (ctx) => {
      const agent = await signIn(ctx, ctx.userId, ctx.destinationCompanyId);
      await ctx.q("DELETE FROM user_company_roles WHERE user_id=$1 AND company_id=$2", [ctx.userId, ctx.sourceCompanyId]);
      const transport = await ctx.ledger(ctx.destinationCompanyId, "TRANSPORT", "Expense");
      const url = "/api/vouchers/payment-receipt";
      const localBody = {
        voucherType: "Payment", voucherDate: "2026-06-15",
        paymentAccountType: "ledger", paymentAccountId: ctx.counterpartCashId,
        currency: "USD", localSupplierVoucher: true,
        entries: [
          { accountType: "ledger", accountId: transport, amount: "6.00" },
          { accountType: "ledger", accountId: transport, amount: "4.00" },
          { accountType: "supplier", accountId: ctx.partnerSupplierId, amount: "15000.00" },
        ],
      };
      const sourceCount = async () => Number((await ctx.q("SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1 AND deleted_at IS NULL", [ctx.sourceCompanyId]))[0].n);
      const before = await sourceCount();
      const posted = await agent.post(url).send({ ...localBody, entries: localBody.entries.slice(0,2), localSupplierVoucher: undefined, clientRequestId: "mixed-create-"+ctx.tag });
      expect(posted.status).toBe(200);
      const id = posted.body.voucher.id;
      // A stale browser sends no localSupplierVoucher field, as in the live failure.
      const legacyBody = { ...localBody, localSupplierVoucher: undefined };
      const preview = await agent.post("/api/intercompany-container-trading/payments/voucher-preview").send({
        voucherType: "Payment", paymentAccountType: "ledger", paymentAccountId: ctx.counterpartCashId,
        entries: localBody.entries.map(({accountType,accountId}) => ({accountType,accountId})),
      });
      expect(preview.status, preview.text).toBe(200);
      expect(preview.body).toEqual({ matched: false });
      const edited = await agent.patch("/api/vouchers/"+id+"/payment-receipt").send(legacyBody);
      expect(edited.status).toBe(200);
      expect(edited.body.voucher.id).toBe(id);
      expect(Number(edited.body.voucher.totalAmount)).toBe(15010);
      const [totals] = await ctx.q("SELECT sum(debit_amount)::text AS debit, sum(credit_amount)::text AS credit, sum(CASE WHEN supplier_id=$2 THEN debit_amount ELSE 0 END)::text AS supplier FROM voucher_entries WHERE voucher_id=$1", [id, ctx.partnerSupplierId]);
      expect(Number(totals.debit)).toBe(15010);
      expect(Number(totals.credit)).toBe(15010);
      expect(Number(totals.supplier)).toBe(15000);
      const receipt = await agent.post(url).send({ ...legacyBody, voucherType: "Receipt", clientRequestId: "mixed-receipt-"+ctx.tag });
      expect(receipt.status).toBe(200);
      const blocked = await agent.patch("/api/vouchers/"+id+"/payment-receipt").send({
        ...legacyBody, entries: [...localBody.entries, { accountType: "ledger", accountId: ctx.accounts.destinationPayableAccountId, amount: "1.00" }],
      });
      expect(blocked.status).toBe(422);
      const foreign = await agent.patch("/api/vouchers/"+id+"/payment-receipt").send({
        ...legacyBody, entries: [...localBody.entries, { accountType: "ledger", accountId: ctx.accounts.sourceSalesAccountId, amount: "1.00" }],
      });
      expect(foreign.status).toBe(403);
      const explicitPair = await agent.post(url).send({ ...legacyBody, intercompanyMirror: mirror(ctx), clientRequestId: "mixed-pair-"+ctx.tag });
      expect(explicitPair.body.code).toBe("IC_VOUCHER_MIXED_ENTRIES");
      expect(await sourceCount()).toBe(before);
    }));

  it("posts supplier payments and receipts in ERP without finance membership in Properties", () =>
    inWorld(async (ctx) => {
      const agent = await signIn(ctx, ctx.userId, ctx.destinationCompanyId);
      await ctx.q("DELETE FROM user_company_roles WHERE user_id=$1 AND company_id=$2", [ctx.userId, ctx.sourceCompanyId]);
      await ctx.q("UPDATE suppliers SET opening_balance=25,opening_balance_side='Cr' WHERE id=$1", [ctx.partnerSupplierId]);
      const url = "/api/vouchers/payment-receipt";
      const body = {
        voucherDate: "2026-06-15", paymentAccountType: "ledger", paymentAccountId: ctx.counterpartCashId,
        entries: [{ accountType: "supplier", accountId: ctx.partnerSupplierId, amount: "10.00" }],
        currency: "USD", localSupplierVoucher: true,
      };
      const count = async (companyId: number) => Number((await ctx.q(
        "SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1 AND deleted_at IS NULL", [companyId]
      ))[0].n);
      const before = await count(ctx.sourceCompanyId);
      const payment = await agent.post(url).send({ ...body, voucherType: "Payment", clientRequestId: "local-pay-"+ctx.tag });
      expect(payment.status).toBe(200);
      const sidebar = await agent.get("/api/accounts/voucher-sidebar");
      expect(sidebar.status).toBe(200);
      expect(sidebar.body.find((a: {type: string; id: number}) => a.type === "supplier" && a.id === ctx.partnerSupplierId)?.balance).toBe(-15);
      const receipt = await agent.post(url).send({ ...body, voucherType: "Receipt", clientRequestId: "local-receive-"+ctx.tag });
      expect(receipt.status).toBe(200);
      const refreshed = await agent.get("/api/accounts/voucher-sidebar");
      expect(refreshed.body.find((a: {type: string; id: number}) => a.type === "supplier" && a.id === ctx.partnerSupplierId)?.balance).toBe(-25);
      expect(await count(ctx.sourceCompanyId)).toBe(before);
      const [movement] = await ctx.q(
        "SELECT sum(debit_amount)::text AS debit,sum(credit_amount)::text AS credit FROM voucher_entries WHERE company_id=$1 AND supplier_id=$2",
        [ctx.destinationCompanyId, ctx.partnerSupplierId]
      );
      expect(Number(movement.debit)).toBe(10);
      expect(Number(movement.credit)).toBe(10);
      const foreign = await agent.post(url).send({ ...body, voucherType: "Payment", entries: [{ accountType: "ledger", accountId: ctx.accounts.destinationPayableAccountId, amount: "10.00" }], clientRequestId: "local-bad-"+ctx.tag });
      expect(foreign.status).toBe(422);
    }));
});

describe("voucher preview", () => {
  it("validates input, ignores unlinked accounts and resolves the counterpart for linked ones", () =>
    inWorld(async (ctx) => {
      const url = "/api/intercompany-container-trading/payments/voucher-preview";
      const invalid = await ctx.agent.post(url).send({ voucherType: "Journal" });
      expect(invalid.status).toBe(400);
      expect(invalid.body.code).toBe("REQUEST_VALIDATION_FAILED");

      const plain = await ctx.agent
        .post(url)
        .send(receipt(ctx, { entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceSalesAccountId }] }));
      expect(plain.body).toEqual({ matched: false });

      const matched = await ctx.agent.post(url).send(receipt(ctx));
      expect(matched.status).toBe(200);
      expect(matched.body.match).toMatchObject({ relationshipId: ctx.relationshipId, role: "source-receipt" });
      expect(matched.body.counterpartCashAccounts.map((a: { id: number }) => a.id)).toEqual([ctx.counterpartCashId]);

      const wrongDirection = await ctx.agent.post(url).send(receipt(ctx, { voucherType: "Payment" }));
      expect(wrongDirection.status).toBe(422);
      expect(wrongDirection.body.code).toBe("IC_VOUCHER_DIRECTION");
    }));

  it("previews the payer side from the destination company", () =>
    inWorld(async (ctx) => {
      const agent = await signIn(ctx, ctx.userId, ctx.destinationCompanyId);
      const res = await agent.post("/api/intercompany-container-trading/payments/voucher-preview").send({
        voucherType: "Payment",
        paymentAccountType: "ledger",
        paymentAccountId: ctx.counterpartCashId,
        entries: [{ accountType: "supplier", accountId: ctx.partnerSupplierId }],
      });
      expect(res.status).toBe(200);
      expect(res.body.match.role).toBe("destination-payment");
      expect(res.body.counterpartCashAccounts.map((a: { id: number }) => a.id)).toEqual([ctx.bankId]);
    }));
});

describe("paired posting refusals", () => {
  it("refuses an explicit mirror when the policy table is missing or the account is not linked", () =>
    inWorld(async (ctx) => {
      toggles.policyTable = false;
      const missing = await ctx.agent
        .post("/api/vouchers/payment-receipt")
        .send(receipt(ctx, { intercompanyMirror: mirror(ctx) }));
      expect(missing.status).toBe(503);
      expect(missing.body.code).toBe("IC_VOUCHER_SCHEMA_UNAVAILABLE");
      // Without the optional table nothing is matched: an ordinary receipt on the
      // same account still posts as a single-company voucher.
      const ordinary = await ctx.agent.post("/api/vouchers/payment-receipt").send(receipt(ctx));
      expect(ordinary.status, ordinary.text).toBeLessThan(300);
      expect(ordinary.body.code).toBeUndefined();
      const [{ n }] = await ctx.q<{ n: number }>(
        `SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1 AND source_module = 'INTERCOMPANY_CONTAINER'`,
        [ctx.destinationCompanyId]
      );
      expect(n).toBe(0);
      toggles.policyTable = true;

      const unlinked = await ctx.agent.post("/api/vouchers/payment-receipt").send(
        receipt(ctx, {
          entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceSalesAccountId, amount: "1" }],
          intercompanyMirror: mirror(ctx),
        })
      );
      expect(unlinked.status).toBe(409);
      expect(unlinked.body.code).toBe("IC_VOUCHER_UNMATCHED");
    }));

  it("refuses offline, draft, multi-entry, unconfirmed and unidentified paired postings", () =>
    inWorld(async (ctx) => {
      const post = (body: Record<string, unknown>) => ctx.agent.post("/api/vouchers/payment-receipt").send(body);
      toggles.lanPrimary = true;
      expect((await post(receipt(ctx))).body.code).toBe("IC_VOUCHER_OFFLINE");
      toggles.lanPrimary = false;

      expect((await post(receipt(ctx, { optional: true }))).body.code).toBe("IC_VOUCHER_DRAFT");
      const noAmount = receipt(ctx, {
        entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId }],
      });
      expect((await post(noAmount)).body.code).toBe("IC_VOUCHER_ENTRY");
      const unconfirmed = await post(receipt(ctx, { intercompanyMirror: { ...mirror(ctx), confirmedBoth: false } }));
      expect(unconfirmed.status).toBe(422);
      expect(unconfirmed.body.code).toBe("IC_VOUCHER_INPUT");
      for (const clientRequestId of [undefined, "short", "bad id with spaces!"]) {
        const res = await post(receipt(ctx, { intercompanyMirror: mirror(ctx), clientRequestId }));
        expect(res.status).toBe(422);
        expect(res.body.code).toBe("IC_VOUCHER_IDEMPOTENCY");
      }
      const [{ count }] = await ctx.q(
        `SELECT count(*)::int AS count FROM intercompany_container_payments WHERE relationship_id = $1`,
        [ctx.relationshipId]
      );
      expect(count).toBe(0);
    }));
});

describe("mirrored receipt", () => {
  it("posts an Admin receipt once in Properties without paying from the linked company", () =>
    inWorld(async (ctx) => {
      await ctx.q("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1 AND company_id=$2", [ctx.userId, ctx.sourceCompanyId]);
      const agent = await signIn(ctx, ctx.userId, ctx.sourceCompanyId);
      const cash = await ctx.ledger(ctx.sourceCompanyId, "LOCALCASH", "Cash");
      const input = receipt(ctx, {
        paymentAccountType: "ledger", paymentAccountId: cash,
        entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "6000" }],
      });
      const preview = await agent.post("/api/intercompany-container-trading/payments/voucher-preview")
        .send({ ...input, propertiesReceiptOnly: true });
      expect(preview.status, preview.text).toBe(200);
      expect(preview.body.localReceiptId).toBeGreaterThan(0);
      const body = { ...input, localReceiptId: preview.body.localReceiptId, clientRequestId: "local-" + ctx.tag };
      const post = (data: object) => agent.post("/api/vouchers/payment-receipt").send(data);
      const count = async (id: number) => Number((await ctx.q("SELECT count(*) AS n FROM vouchers WHERE company_id=$1", [id]))[0].n);
      const before = await count(ctx.sourceCompanyId);
      const other = await count(ctx.destinationCompanyId);
      expect((await post({ ...body, clientRequestId: "stale-" + ctx.tag, localReceiptId: body.localReceiptId + 1 })).status).toBe(409);
      expect((await post({ ...body, clientRequestId: "mixed-" + ctx.tag, intercompanyMirror: mirror(ctx) })).status).toBe(422);
      expect((await post({ ...body, clientRequestId: "foreign-" + ctx.tag, paymentAccountId: ctx.counterpartCashId })).status).toBe(422);
      const result = await post(body);
      expect(result.status, result.text).toBe(200);
      expect((await post(body)).body.replayed).toBe(true);
      expect(await count(ctx.sourceCompanyId)).toBe(before + 1);
      expect(await count(ctx.destinationCompanyId)).toBe(other);
      const lines = await ctx.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY debit_amount DESC", [result.body.voucher.id]);
      expect(lines.map((line) => [line.ledger_account_id, Number(line.debit_amount), Number(line.credit_amount)]))
        .toEqual([[cash, 6000, 0], [ctx.accounts.sourceReceivableAccountId, 0, 6000]]);
    }));

  it("posts both company vouchers once, replays the same request and blocks editing them", () =>
    inWorld(async (ctx) => {
      const body = receipt(ctx, { intercompanyMirror: mirror(ctx), clientRequestId: `req-${ctx.tag}` });
      const first = await ctx.agent.post("/api/vouchers/payment-receipt").send(body);
      expect(first.status).toBe(201);
      expect(first.body).toMatchObject({
        intercompanyMirrored: true,
        relationshipId: ctx.relationshipId,
        replayed: false,
      });
      const replay = await ctx.agent.post("/api/vouchers/payment-receipt").send(body);
      // The request-level replay cache answers with the original status and marks the body replayed.
      expect(replay.status).toBe(201);
      expect(replay.body).toMatchObject({ paymentId: first.body.paymentId, replayed: true });
      const payments = await ctx.q(`SELECT id FROM intercompany_container_payments WHERE relationship_id = $1`, [
        ctx.relationshipId,
      ]);
      expect(payments).toHaveLength(1);

      const edit = await ctx.agent
        .patch(`/api/vouchers/${first.body.sourceVoucherId}/payment-receipt`)
        .send(receipt(ctx));
      expect(edit.status).toBe(409);
      expect(edit.body.code).toBe("IC_VOUCHER_IMMUTABLE");
      // The destination voucher belongs to the other company, so this session cannot see it as paired.
      const other = await ctx.agent
        .patch(`/api/vouchers/${first.body.destinationVoucherId}/payment-receipt`)
        .send(receipt(ctx));
      expect(other.body.code).not.toBe("IC_VOUCHER_IMMUTABLE");
    }));

  it("refuses the same bank transfer reference twice for the pair, ignoring case and spaces", () =>
    inWorld(async (ctx) => {
      const first = await ctx.agent
        .post("/api/vouchers/payment-receipt")
        .send(receipt(ctx, { intercompanyMirror: mirror(ctx), clientRequestId: `req-a-${ctx.tag}` }));
      expect(first.status, first.text).toBe(201);
      const again = await ctx.agent.post("/api/vouchers/payment-receipt").send(
        receipt(ctx, {
          entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "15.00" }],
          intercompanyMirror: { ...mirror(ctx), transferReference: "  trf-778899 " },
          clientRequestId: `req-b-${ctx.tag}`,
        })
      );
      expect([again.status, again.body.code], again.text).toEqual([409, "IC_TRANSFER_REFERENCE_DUPLICATE"]);
      expect(again.body.message).toMatch(/already recorded for this company pair/);
      const payments = await ctx.q(`SELECT id FROM intercompany_container_payments WHERE relationship_id = $1`, [
        ctx.relationshipId,
      ]);
      expect(payments).toHaveLength(1);
    }));

  it("refuses a confirmed transfer when the counterpart cash account is not the partner's", () =>
    inWorld(async (ctx) => {
      const res = await ctx.agent.post("/api/vouchers/payment-receipt").send(
        receipt(ctx, {
          currency: "CFA",
          exchangeRate: "600",
          intercompanyMirror: { ...mirror(ctx), counterpartCashAccount: { type: "bank", id: ctx.bankId } },
          clientRequestId: `req-bad-${ctx.tag}`,
        })
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.code).toMatch(/^IC_/);
    }));
});

describe("edit guard", () => {
  it("reclassifies only an already recorded local receipt credit, without posting another voucher", () =>
    inWorld(async (ctx) => {
      const cash = await ctx.ledger(ctx.sourceCompanyId, "LOCALCASH", "Cash");
      const oldCredit = await ctx.ledger(ctx.sourceCompanyId, "OLDCREDIT", "Liability");
      const voucherId = await ctx.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, description, source_module)
         VALUES ($1, $2, 'Receipt', '2026-06-15', '40', 'Received', NULL) RETURNING id`,
        [ctx.sourceCompanyId, `${ctx.tag}-LOCAL-RC`]
      );
      await ctx.q(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
         VALUES ($1,$2,40,0),($1,$3,0,40)`, [voucherId, cash, oldCredit]
      );
      const before = await ctx.q("SELECT id, ledger_account_id, debit_amount, credit_amount FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [voucherId]);
      const body = receipt(ctx, { paymentAccountType: "ledger", paymentAccountId: cash, notes: "Received", currency: "USD" });
      const invalid = await ctx.agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send({
        ...body, entries: [{ accountType: "ledger", accountId: ctx.accounts.sourceReceivableAccountId, amount: "41" }],
      });
      expect(invalid.status).toBe(409);
      const corrected = await ctx.agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send(body);
      expect(corrected.status).toBe(200);
      const after = await ctx.q("SELECT id, ledger_account_id, debit_amount, credit_amount FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [voucherId]);
      expect(after).toEqual([before[0], { ...before[1], ledger_account_id: ctx.accounts.sourceReceivableAccountId }]);
      const pairs = await ctx.q("SELECT id FROM intercompany_container_payments WHERE source_receipt_voucher_id=$1", [voucherId]);
      expect(pairs).toEqual([]);
    }));

  it("refuses editing an ordinary voucher into a linked account and passes other edits through", () =>
    inWorld(async (ctx) => {
      const voucherId = await ctx.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
         VALUES ($1, $2, 'Receipt', '2026-06-01', '5') RETURNING id`,
        [ctx.sourceCompanyId, `${ctx.tag}-RC`]
      );
      const linked = await ctx.agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send(receipt(ctx));
      expect(linked.status).toBe(409);
      expect(linked.body.code).toBe("IC_VOUCHER_EDIT");

      const notNumeric = await ctx.agent.patch(`/api/vouchers/abc/payment-receipt`).send(receipt(ctx));
      expect(notNumeric.body.code).toBeUndefined();
      const ordinary = await ctx.agent
        .patch(`/api/vouchers/${voucherId}/payment-receipt`)
        .send({ voucherType: "Journal" });
      expect(ordinary.body.code).toBeUndefined();
    }));
});
