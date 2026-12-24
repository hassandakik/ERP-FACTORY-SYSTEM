/** Moving container purchasing from an ERP company to Properties: the reviews, the one-time move and what follows it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubTestCutover } from "./helpers/committedHistoricalTrade";
import { approvedMove, MOVE_EVIDENCE, purchasingGroupWorld, reviewedMove } from "./helpers/purchasingGroupWorld";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

describe("reviewing the move of container purchasing", () => {
  it("shows what would be transferred without posting anything", async () => {
    await withRolledBackPool(async (client) => {
      const g = await purchasingGroupWorld(client);
      const m = await reviewedMove(g);
      const { baselineDigest, mappings } = m;
      expect(m.summary).toMatchObject({
        containers: [{ containerId: g.seed.containerId, cost: "100.00", poIds: [g.seed.poId] }],
        creditBalances: [{ companyId: g.child, childBalance: "-250.00", parentBalance: "250.00" }],
        summary: { isFormerParent: true, containers: 1, landedTotal: "100.00", suppliers: 1, issueCount: 0 },
      });
      const full = await m.get("cutover-baseline");
      expect(full.body.digest).toBe(baselineDigest);

      const mapped = await m.post("cutover-mapping-preview", { baselineDigest, mappings });
      expect(mapped.body.data.projection).toMatchObject({ before: "-30.00", after: "-30.00", difference: "0.00" });
      const supplier = await m.post("supplier-transfer-preview", {
        baselineDigest,
        mappings,
        postingDate: m.asOf,
        reason: "Properties buys from now on",
      });
      expect(supplier.body.data).toMatchObject({ readySupplierIds: [g.seed.external], signedTransferTotal: "-30.00" });
      const credit = {
        companyId: g.child,
        action: "retain-pair",
        receivableAccountId: g.parentReceivable,
        evidence: MOVE_EVIDENCE,
      };
      const freeze = (creditReviews: object[], over: object = {}) =>
        m.post("phase2-review-freeze", { baselineDigest, mappings, parentReviews: [], creditReviews, ...over });
      const frozen = await freeze([credit]);
      expect(frozen.body.data).toMatchObject({
        creditReviews: [credit],
        holds: { creditCompanyIds: [], supplierIds: [] },
        financialPostingAuthorized: false,
      });
      const held = await freeze([{ ...credit, action: "hold", receivableAccountId: null }]);
      expect(held.body.data.holds.creditCompanyIds).toEqual([g.child]);
      const refused = async (creditReviews: object[], over: object = {}) => {
        const res = await freeze(creditReviews, over);
        return `${res.status} ${res.body.message}`;
      };
      expect(await refused([])).toBe("400 Every former child needs one credit disposition");
      expect(await refused([{ ...credit, action: "hold" }])).toBe(
        "400 A held credit pair must not specify an accepted account"
      );
      expect(await refused([{ ...credit, receivableAccountId: g.childCredit }])).toBe(
        "400 Credit disposition does not match the original account evidence"
      );
      expect(await refused([credit], { mappings: [] })).toBe("400 Every source supplier needs an explicit disposition");
      expect(await refused([credit], { baselineDigest: "0".repeat(64) })).toBe(
        "409 Accounting evidence changed. Capture a new baseline."
      );

      const parent = await m.post("parent-cutover-preview", m.parent);
      expect(parent.body.data).toMatchObject({
        outstandingOtwContainerIds: [g.seed.containerId],
        topology: {
          changes: [
            { companyId: g.seed.erp, oldParentId: null, newParentId: g.seed.properties },
            { companyId: g.child, oldParentId: g.seed.erp, newParentId: g.seed.properties },
          ],
        },
        openingBalanceWrites: false,
      });
      const stale = await m.post("parent-cutover-preview", { ...m.parent, baselineDigest: "0".repeat(64) });
      expect(`${stale.status} ${stale.body.message}`).toBe("409 Accounting evidence changed; capture a new baseline");
      const otw = await m.post("historical-otw-preview", m.otw);
      expect(otw.body.data.rows).toMatchObject([{ cost: { goods: "100.00", charges: "0.00", landed: "100.00" } }]);
      const { review } = await approvedMove(m);
      expect(review).toMatchObject({
        groupHolds: [],
        heldContainers: [],
        parentHolds: [],
        signedSupplierTotal: "-30.00",
        plannedSetup: { ledgers: 10, relationships: 2, suppliers: 2 },
      });
      expect(await g.w.q("SELECT id FROM vouchers WHERE company_id=$1", [g.seed.properties])).toEqual([]);
      expect((await m.get("cutover-baseline")).body.digest).toBe(baselineDigest);
    });
  });

  it("is refused outside Properties, for another company and while permanent moves are switched off", async () => {
    await withRolledBackPool(async (client) => {
      const g = await purchasingGroupWorld(client);
      vi.stubEnv("PROPERTIES_TEST_CUTOVER_ENABLE", undefined);
      vi.stubEnv("PROPERTIES_PRODUCTION_OTW_ENABLE", undefined);
      const m = await reviewedMove(g);
      const off = await m.get("test-cutover-status");
      expect(off.body).toEqual({
        enabled: false,
        result: null,
        message: "Permanent transfers are disabled on this service.",
      });
      const { body } = await approvedMove(m);
      const test = await m.post("test-cutover-commit", body);
      expect(`${test.status} ${test.body.message}`).toBe(
        "403 Permanent cutover is restricted to the explicitly configured isolated test database"
      );
      const { confirmation, backupReference, expectedContainerCount, expectedLandedTotal, ...reviewed } = body;
      expect([confirmation, backupReference, expectedContainerCount, expectedLandedTotal]).toHaveLength(4);
      const production = await m.post("production-cutover-commit", reviewed);
      expect(`${production.status} ${production.body.message}`).toBe(
        "403 Production transfer requires Developer access on the production service"
      );
      const status = await m.get("production-cutover-status");
      expect(status.body).toMatchObject({ enabled: false, result: null });
      const exported = await m.post("production-cutover-review-export", reviewed);
      expect(exported.body).toMatchObject({
        propertiesCompanyId: g.seed.properties,
        requestDigest: expect.stringMatching(/^[0-9a-f]{64}$/),
        productionAuthorizationGranted: false,
      });
      const invalid = await m.get("production-cutover-status", { erpCompanyId: "x" });
      expect(`${invalid.status} ${invalid.body.message}`).toBe("400 Invalid audit parameters");
      await g.switchTo(g.seed.erp);
      const wrongCompany = await m.get("cutover-baseline");
      expect(`${wrongCompany.status} ${wrongCompany.body.message}`).toMatch(/^400 Trading is available only from an/);
      await g.w.q("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1", [g.w.userId]);
      await g.switchTo(g.seed.properties);
      expect((await m.get("cutover-baseline")).status).toBe(403);
    });
  });
});

describe("the one-time move", () => {
  it("transfers suppliers and the container once, then hands the old credit over and keeps the history", async () => {
    await withRolledBackPool(async (client) => {
      const g = await purchasingGroupWorld(client);
      const m = await reviewedMove(g);
      const { body } = await approvedMove(m);
      await stubTestCutover(g.w);
      const commit = (input: object) => m.post("test-cutover-commit", input);
      const wrongTotal = await commit({ ...body, expectedLandedTotal: "100.01" });
      expect(wrongTotal.body).toEqual({
        message: "Reviewed test container count or landed total changed. Check test cutover status before any retry.",
        code: "TEST_CUTOVER_CHECK_STATUS",
      });
      const moved = await commit(body);
      expect(moved.status, moved.text).toBe(200);
      expect(moved.body).toMatchObject({
        committed: true,
        replayed: false,
        payload: {
          convertedContainers: 1,
          otwSummary: { landedTotal: "100.00", signedTransferTotal: "-30.00", containerIds: [g.seed.containerId] },
          independentConsolidation: { passed: true },
        },
      });
      const parents = await g.w.q(
        "SELECT id, parent_company_id AS parent FROM companies WHERE id=ANY($1) ORDER BY id",
        [[g.seed.properties, g.seed.erp, g.child]]
      );
      expect(parents).toEqual([
        { id: g.seed.properties, parent: null },
        { id: g.seed.erp, parent: g.seed.properties },
        { id: g.child, parent: g.seed.properties },
      ]);
      const [container] = await g.w.q("SELECT company_id AS company, status FROM containers WHERE id=$1", [
        g.seed.containerId,
      ]);
      expect(container).toEqual({ company: g.seed.properties, status: "OTW" });
      expect((await commit(body)).body).toMatchObject({ id: moved.body.id, replayed: true });
      const changed = await commit({ ...body, backupReference: "another-backup" });
      expect(changed.body.message).toContain("This test database already has a committed cutover.");
      const status = await m.get("test-cutover-status");
      expect(status.body).toMatchObject({ enabled: true, result: { id: moved.body.id } });

      const review = await m.get("test-cutover-status", { creditHandover: 1 });
      expect(review.body).toMatchObject({
        committed: false,
        preview: { data: { plan: { signedTransferTotal: "250.00", held: false } } },
      });
      const handover = {
        mode: "credit-handover",
        expectedDigest: review.body.preview.digest,
        backupReference: "backup-2026-06",
        confirmation: "REUSE ORIGINAL CREDIT ACCOUNTS ON TEST",
      };
      const outdated = await commit({ ...handover, expectedDigest: "0".repeat(64) });
      expect(outdated.status).toBe(409);
      const handed = await commit(handover);
      expect(handed.status, handed.text).toBe(200);
      const [row] = handed.body.result.payload.rows;
      expect(row).toMatchObject({ companyId: g.child, originalChildAccountId: g.childCredit, carryBalance: "250.00" });
      const balance = async (account: number) =>
        (
          await g.w.q<{ balance: number }>(
            "SELECT SUM(debit_amount-credit_amount)::float8 AS balance FROM voucher_entries WHERE ledger_account_id=$1",
            [account]
          )
        )[0].balance;
      expect(await balance(g.parentReceivable)).toBe(0);
      expect(await balance(row.propertiesReceivableId)).toBe(250);
      expect(await balance(g.childCredit)).toBe(-250);
      expect((await commit(handover)).body.result.id).toBe(handed.body.result.id);
      const done = await m.get("test-cutover-status", { creditHandover: 1 });
      expect(done.body).toMatchObject({ committed: true, result: { id: handed.body.result.id } });

      const [supplier] = moved.body.payload.otwSummary.suppliers;
      const history = (query: object) =>
        g.agent.get("/api/intercompany-container-trading/supplier-history").query(query);
      const kept = await history({ targetSupplierId: supplier.targetSupplierId, asOf: m.asOf });
      expect(kept.body.continuity).toMatchObject({
        originalArchivedClosing: "-30.00",
        liveTargetClosing: "-30.00",
        combinedClosing: "-30.00",
        rows: [
          { voucherType: "Purchase", creditUsd: "100.00", runningBalance: "-100.00" },
          { voucherType: "Payment", debitUsd: "70.00", runningBalance: "-30.00" },
        ],
      });
      const foreign = await history({ targetSupplierId: g.seed.external });
      expect(foreign.status).toBeGreaterThanOrEqual(400);
    });
  });

  it("hands a freight creditor paid by the parent over to Properties with its open balance", async () => {
    await withRolledBackPool(async (client) => {
      const g = await purchasingGroupWorld(client, "periodic-freight");
      const m = await reviewedMove(g);
      const { body } = await approvedMove(m);
      await stubTestCutover(g.w);
      const moved = await m.post("test-cutover-commit", body);
      expect(moved.status, moved.text).toBe(200);
      const pair = { srcCompanyId: g.seed.erp, destCompanyId: g.seed.properties };
      const call = async (step: "preview" | "execute", input: object) => {
        const res = await g.agent.post(`/api/admin/account-migration/${step}`).send({ ...pair, ...input });
        return { status: res.status, message: res.body.message, body: res.body, text: res.text };
      };
      const mode = "properties-freight-handover";
      const accountIds = [Number(g.seed.freightAccount)];
      const plain = await call("preview", { accountIds: [g.seed.cash], mode });
      expect(plain.message).toBe("No verified historical freight creditor matches this selection");
      const ordinary = await call("execute", { accountIds });
      expect(`${ordinary.status} ${ordinary.message}`).toBe(
        "409 Use the historical Properties freight handover mode; ordinary migration must not rewrite converted freight history"
      );
      const preview = await call("preview", { accountIds, mode });
      expect(preview.status, preview.text).toBe(200);
      expect(preview.body.freightHandover).toMatchObject({
        signedBalance: "-20.00",
        originalFreightTotal: "20.00",
      });
      const digest: string = preview.body.freightHandover.digest;
      const stale = await call("execute", { accountIds, expectedFreightHandoverDigest: "0".repeat(64) });
      expect(stale.status).toBeGreaterThanOrEqual(400);
      const done = await call("execute", { accountIds, expectedFreightHandoverDigest: digest });
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({ freightHandover: true, signedBalance: "-20.00", movedVoucherCount: 0 });
      const accounts = await g.w.q(
        `SELECT a.company_id AS company, a.active, SUM(e.debit_amount-e.credit_amount)::float8 AS balance
           FROM ledger_accounts a JOIN voucher_entries e ON e.ledger_account_id=a.id
          WHERE a.id=ANY($1) GROUP BY a.id ORDER BY a.id`,
        [[accountIds[0], done.body.successorAccountId]]
      );
      expect(accounts).toEqual([
        { company: g.seed.erp, active: false, balance: 0 },
        { company: g.seed.properties, active: true, balance: -20 },
      ]);
      const twice = await call("preview", { accountIds, mode });
      expect(twice.status).toBeGreaterThanOrEqual(400);
    });
  });
});
