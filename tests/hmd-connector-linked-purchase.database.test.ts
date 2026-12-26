import { activeMemberships } from "../server/services/hmdConnector/linkedReceiptAccess";
import { connectorTransaction } from "../server/services/hmdConnector/connectorTransaction";
import { createHash, randomBytes } from "node:crypto";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createHmdLinkedPurchaseServices } from "../server/services/hmdConnector/linkedPurchaseBindings";
import { createHmdLinkedReceiptServices } from "../server/services/hmdConnector/linkedReceiptBindings";
import { createHmdLinkedReceiptReversalServices } from "../server/services/hmdConnector/linkedReceiptReversalBindings";
import { createHmdPurchaseImportServices } from "../server/services/hmdConnector/purchaseImportBindings";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { createPhase6Purchasing, ERP_COMMIT } from "hmd-system-connector/purchasing";
import { createPhase7Inventory } from "hmd-system-connector/inventory";
import { createIsolatedFileVault } from "hmd-system-connector/mcp/isolated-files";
import { buildMcpRegistry } from "hmd-system-connector/mcp/registry";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { createOperationService } from "hmd-system-connector/security/operations";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";

const suffix = randomBytes(5).toString("hex");
const day = "2026-12-16";
let pool: Pool;
let world: IntercompanyTradeWorld;
let approverId = "";
let externalCode = "";
let firstCode = "";
let secondCode = "";
let sourceSecondItemId = 0;
let destinationSecondItemId = 0;

async function workbook(containerNumber: string, marker: string): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook();
  book.creator = `Synthetic Eurogulf-style ${marker}`;
  const sheet = book.addWorksheet("Purchase");
  sheet.addRow([
    "PO_Number",
    "Container_Number",
    "Supplier_Code",
    "Item_Barcode",
    "Item_Name",
    "Quantity",
    "Rate",
    "Currency",
    "Freight",
    "Document_Charges",
  ]);
  sheet.addRow([
    `EG-A-${suffix}`,
    containerNumber,
    externalCode,
    firstCode,
    "Bales",
    "3.000",
    "80.00",
    "USD",
    "10.00",
    "5.00",
  ]);
  sheet.addRow([
    `EG-B-${suffix}`,
    containerNumber,
    externalCode,
    secondCode,
    "Sheets",
    "2.000",
    "130.00",
    "USD",
    "",
    "",
  ]);
  return new Uint8Array(await book.xlsx.writeBuffer());
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD linked-purchase tests require an isolated localhost database");
  }
  pool = new Pool({ connectionString: url.toString(), max: 16 });
  const client = await pool.connect();
  try {
    world = await createIntercompanyTradeWorld(client, { separateSourceStock: true });
    approverId = await world.otherUser([
      [world.sourceCompanyId, "Owner"],
      [world.destinationCompanyId, "Owner"],
    ]);
    const supplier = await world.q<{ code: string }>("SELECT code FROM suppliers WHERE id=$1", [
      world.externalSupplierId,
    ]);
    externalCode = supplier[0].code;
    const first = await world.q<{ code: string }>(
      "SELECT code FROM stock_items WHERE company_id=$1 ORDER BY id LIMIT 1",
      [world.sourceCompanyId]
    );
    firstCode = first[0].code;
    secondCode = `EG-${world.tag}-2`;
    sourceSecondItemId = await world.one(
      "INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Sheets','kg') RETURNING id",
      [world.sourceCompanyId, secondCode]
    );
    destinationSecondItemId = await world.one(
      "INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Sheets','kg') RETURNING id",
      [world.destinationCompanyId, secondCode]
    );
  } finally {
    client.release();
  }
  await pool.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
});

afterAll(async () => {
  if (!pool) return;
  await pool.query("DROP TRIGGER IF EXISTS hmd_force_linked_audit_failure ON intercompany_audit_events");
  await pool.query("DROP FUNCTION IF EXISTS hmd_force_linked_audit_failure() CASCADE");
  await pool.query("DROP TRIGGER IF EXISTS hmd_force_linked_receipt_audit_failure ON intercompany_audit_events");
  await pool.query("DROP FUNCTION IF EXISTS hmd_force_linked_receipt_audit_failure() CASCADE");
  await pool.end();
});

describe("HMD canonical linked Properties purchase", () => {
  it("exposes a dedicated linked-purchase service instead of routing through the ordinary importer", () => {
    expect(typeof createHmdLinkedPurchaseServices).toBe("function");
    expect(typeof createHmdLinkedReceiptServices).toBe("function");
    expect(typeof createHmdLinkedReceiptReversalServices).toBe("function");
  });

  it("posts one synthetic linked OTW purchase with exact scope, approval, replay, concurrency and rollback", async () => {
    const crypto = createNodeSecurityCrypto();
    const actor = Object.freeze({
      employeeId: world.userId,
      authEpoch: "linked-auth-1",
      enrollmentEpoch: "linked-enrollment-1",
      clientId: "hmd-linked-client",
      familyId: "hmd-linked-family",
      resource: "https://hmd-linked.invalid/mcp",
    });
    const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "linked-approver-auth-1" });
    const vault = createIsolatedFileVault({
      clock: { now: () => Date.now() },
      crypto,
      authorize: async (current: { employeeId: string }, companyId: number) =>
        current.employeeId === world.userId && companyId === world.sourceCompanyId,
      digestBytes: (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("base64url"),
    });
    const layer = createPhase6Purchasing({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      reviewId: `erp-linked-purchase-${ERP_COMMIT.slice(0, 12)}`,
      vault,
      clock: { now: () => Date.now() },
      crypto,
      services: createHmdPurchaseImportServices({ erpCommit: ERP_COMMIT }),
      linkedServices: createHmdLinkedPurchaseServices({ erpCommit: ERP_COMMIT }),
    });
    const receiptLayer = createPhase7Inventory({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings: [],
      reviewId: `erp-linked-receipt-${ERP_COMMIT.slice(0, 12)}`,
      linkedReceiptServices: createHmdLinkedReceiptServices({ erpCommit: ERP_COMMIT }),
      clock: { now: () => Date.now() },
      crypto,
    });
    const registry = buildMcpRegistry([...layer.tools, ...receiptLayer.tools], "0.26.0");
    const store = createPostgresSecurityStore(pool);
    const service = createOperationService({
      clock: { now: () => Date.now() },
      crypto,
      registry: new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation])),
      policy: {
        allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
          current.employeeId === world.userId &&
          intent.companyId === world.sourceCompanyId &&
          layer.checkApprovalIntent(current, intent) &&
          receiptLayer.checkApprovalIntent(current, intent),
        projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
          receiptLayer.checkProjection(intent, value, layer.checkProjection(intent, value, value as Json)),
        allowApproval: async (context: unknown, employeeId: string, _requester: typeof actor, intent: Intent) => {
          if (employeeId !== approverId || intent.companyId !== world.sourceCompanyId) return false;
          const memberships = await activeMemberships(
            connectorTransaction(context as import("pg").PoolClient),
            { employeeId },
            [world.sourceCompanyId, world.destinationCompanyId]
          );
          return memberships.length === 2;
        },
      },
      identityService: {
        assertEnabled: async () => undefined,
        verifyBrowser: async () => approver,
        active: async (_tx: unknown, employeeId: string) => (employeeId === approverId ? approver : actor),
      },
      oauth: {
        authenticate: async (_tx: unknown, token: string) => {
          if (token !== "hmd-linked-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (context: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const put = async (containerNumber: string, marker: string) =>
      vault.put(actor, world.sourceCompanyId, {
        name: `${marker}.xlsx`,
        mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        bytes: await workbook(containerNumber, marker),
      });
    const preview = async (
      fileId: string,
      containerNumber: string,
      destinationCompanyId = world.destinationCompanyId,
      accountId?: number
    ) =>
      (
        await registry.call(service, "hmd-linked-token", "hmd_linked_purchase_import_preview", {
          companyId: world.sourceCompanyId,
          input: {
            ...(accountId ? { parentPayment: { accountId, charges: ["freight"] } } : {}),
            fileId,
            containerNumber,
            externalSupplierId: world.externalSupplierId,
            destinationCompanyId,
            importDate: day,
            currency: "USD",
          },
        })
      ).data;
    const prepare = (view: { previewId: string; plan: { request: { requestKey: string } } }, key: string) =>
      registry.call(service, "hmd-linked-token", "hmd_linked_purchase_import_post_prepare", {
        companyId: world.sourceCompanyId,
        input: { previewId: view.previewId, plan: view.plan },
        idempotencyKey: key,
      });
    const approve = async (pending: { approvalId: string }) => {
      const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
      await service.decideApproval(
        { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
        "verified-browser-proof"
      );
    };
    const execute = (
      view: { previewId: string; plan: { request: { requestKey: string } } },
      pending: { approvalId: string },
      key: string
    ) =>
      registry.call(service, "hmd-linked-token", "hmd_linked_purchase_import_post_execute", {
        companyId: world.sourceCompanyId,
        input: { previewId: view.previewId, plan: view.plan },
        idempotencyKey: key,
        approvalId: pending.approvalId,
      });

    const catalogBefore = await pool.query(
      "SELECT count(*)::int AS n FROM stock_items WHERE company_id=ANY($1::int[])",
      [[world.sourceCompanyId, world.destinationCompanyId]]
    );
    const containerNumber = `EG-SYN-${suffix}-ONE`;
    const ref = await put(containerNumber, "one");
    await expect(preview(ref.fileId, containerNumber, world.sourceCompanyId)).rejects.toThrow();
    const view = await preview(ref.fileId, containerNumber);
    expect(view.plan.document).toMatchObject({ itemsTotal: "500.00", chargesTotal: "15.00", grandTotal: "515.00" });
    expect(view.plan.document.charges.documentCharges).toBe("5.00");
    expect(view.plan.canonicalPlan).toMatchObject({
      destinationCompanyId: world.destinationCompanyId,
      destinationOrder: { grandTotal: "515.00" },
      sourceOrderNumbers: [`EG-A-${suffix}`, `EG-B-${suffix}`],
    });
    expect(view.plan.canonicalPlan.mappings).toEqual([
      expect.objectContaining({ destinationStockItemId: world.stockItemId, match: "supplier_mapping" }),
      expect.objectContaining({
        sourceStockItemId: sourceSecondItemId,
        destinationStockItemId: destinationSecondItemId,
      }),
    ]);

    const pending = await prepare(view, `linked-${suffix}-one`);
    await approve(pending);
    const altered = structuredClone(view);
    altered.plan.canonicalPlan.destinationOrder.grandTotal = "516.00";
    await expect(execute(altered, pending, `linked-${suffix}-one`)).rejects.toThrow();
    await pool.query("UPDATE intercompany_relationship_policies SET version=version+1 WHERE id=$1", [
      world.relationshipId,
    ]);
    await expect(execute(view, pending, `linked-${suffix}-one`)).rejects.toThrow();

    const currentView = await preview(ref.fileId, containerNumber);
    const currentPending = await prepare(currentView, `linked-${suffix}-current`);
    await approve(currentPending);
    await pool.query("update user_company_roles set pos_view_only=true where user_id=$1 and company_id=$2", [
      approverId,
      world.destinationCompanyId,
    ]);
    await expect(execute(currentView, currentPending, `linked-${suffix}-current`)).rejects.toThrow();
    await pool.query("update user_company_roles set pos_view_only=false where user_id=$1 and company_id=$2", [
      approverId,
      world.destinationCompanyId,
    ]);
    await pool.query("update users set hidden_erp_cost_fields=ARRAY['cost'] where id=$1", [world.userId]);
    await expect(execute(currentView, currentPending, `linked-${suffix}-current`)).rejects.toThrow();
    await pool.query("update users set hidden_erp_cost_fields='{}' where id=$1", [world.userId]);
    await pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
      world.userId,
      world.sourceCompanyId,
    ]);
    await expect(execute(currentView, currentPending, `linked-${suffix}-current`)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
      world.userId,
      world.sourceCompanyId,
    ]);
    await pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
      approverId,
      world.destinationCompanyId,
    ]);
    await expect(execute(currentView, currentPending, `linked-${suffix}-current`)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
      approverId,
      world.destinationCompanyId,
    ]);

    const parentCash = Number(
      (
        await pool.query(
          "INSERT INTO ledger_accounts(company_id,code,name,account_type,active) VALUES($1,$2,'Parent cash','Cash',TRUE) RETURNING id",
          [world.sourceCompanyId, `PC-${suffix}`]
        )
      ).rows[0].id
    );
    const finalView = await preview(ref.fileId, containerNumber, world.destinationCompanyId, parentCash);
    expect(finalView.plan.canonicalPlan.journal).toContainEqual({
      companyId: world.sourceCompanyId,
      targetId: parentCash,
      targetType: "account",
      side: "credit",
      amount: "10.00",
      voucherKey: "parent-payment",
    });
    const finalPending = await prepare(finalView, `linked-${suffix}-final`);
    await approve(finalPending);
    const committed = await execute(finalView, finalPending, `linked-${suffix}-final`);
    expect(committed).toMatchObject({ status: "committed", replayed: false });
    expect(await execute(finalView, finalPending, `linked-${suffix}-final`)).toMatchObject({
      receiptId: committed.receiptId,
      replayed: true,
    });

    expect(
      (
        await pool.query(
          "SELECT credit_amount::numeric(20,2) AS paid FROM voucher_entries WHERE ledger_account_id=$1",
          [parentCash]
        )
      ).rows
    ).toEqual([{ paid: "10.00" }]);
    const rows = await pool.query(
      `SELECT c.id AS container_id,c.status,c.offload_date,t.id AS trade_id,
        count(DISTINCT CASE WHEN p.company_id=$2 THEN p.id END)::int AS destination_pos,
        count(DISTINCT CASE WHEN p.company_id=$1 THEN p.id END)::int AS source_pos
       FROM containers c JOIN intercompany_trades t ON t.physical_container_id=c.id
       JOIN purchase_orders p ON p.container_id=c.id
       WHERE c.company_id=$1 AND c.container_number=$3
       GROUP BY c.id,t.id`,
      [world.sourceCompanyId, world.destinationCompanyId, containerNumber]
    );
    expect(rows.rows).toEqual([
      expect.objectContaining({ status: "OTW", offload_date: null, destination_pos: 1, source_pos: 2 }),
    ]);
    const tradeId = rows.rows[0].trade_id;
    expect(
      (await pool.query("SELECT id FROM intercompany_destination_receipts WHERE trade_id=$1", [tradeId])).rows
    ).toEqual([]);
    expect(
      (await pool.query("SELECT id FROM inventory WHERE company_id=$1", [world.destinationCompanyId])).rows
    ).toEqual([]);
    expect(
      (
        await pool.query(
          "SELECT charge_type,amount::text FROM container_charges WHERE container_id=$1 ORDER BY charge_type",
          [rows.rows[0].container_id]
        )
      ).rows
    ).toEqual([
      { charge_type: "Document Charges", amount: "5.00" },
      { charge_type: "Freight", amount: "10.00" },
    ]);
    const accounting = await pool.query(
      `WITH container_vouchers AS (
         SELECT DISTINCT p.voucher_id FROM purchase_orders p WHERE p.container_id=$1
       )
       SELECT v.company_id,e.ledger_account_id,e.supplier_id,
         sum(e.debit_amount)::text AS debit_amount,
         sum(e.credit_amount)::text AS credit_amount
       FROM container_vouchers cv
       JOIN vouchers v ON v.id=cv.voucher_id
       JOIN voucher_entries e ON e.voucher_id=v.id
       GROUP BY v.company_id,e.ledger_account_id,e.supplier_id
       ORDER BY v.company_id,e.ledger_account_id NULLS LAST,e.supplier_id NULLS LAST`,
      [rows.rows[0].container_id]
    );
    expect(accounting.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          company_id: world.sourceCompanyId,
          supplier_id: world.externalSupplierId,
          credit_amount: "515.00",
        }),
        expect.objectContaining({
          company_id: world.destinationCompanyId,
          ledger_account_id: world.accounts.destinationGitAccountId,
          debit_amount: "515.00",
        }),
        expect.objectContaining({
          company_id: world.destinationCompanyId,
          supplier_id: world.partnerSupplierId,
          credit_amount: "515.00",
        }),
      ])
    );
    expect(
      (
        await pool.query("SELECT count(*)::int AS n FROM stock_items WHERE company_id=ANY($1::int[])", [
          [world.sourceCompanyId, world.destinationCompanyId],
        ])
      ).rows
    ).toEqual(catalogBefore.rows);

    const raceContainer = `EG-SYN-${suffix}-RACE`;
    const raceA = await preview((await put(raceContainer, "race-a")).fileId, raceContainer);
    const raceB = await preview((await put(raceContainer, "race-b")).fileId, raceContainer);
    const racePendingA = await prepare(raceA, `linked-${suffix}-race-a`);
    const racePendingB = await prepare(raceB, `linked-${suffix}-race-b`);
    await approve(racePendingA);
    await approve(racePendingB);
    const race = await Promise.allSettled([
      execute(raceA, racePendingA, `linked-${suffix}-race-a`),
      execute(raceB, racePendingB, `linked-${suffix}-race-b`),
    ]);
    const raceSummary = race.map((result) =>
      result.status === "fulfilled"
        ? { status: result.status }
        : { status: result.status, reason: String(result.reason) }
    );
    expect(
      race.filter((result) => result.status === "fulfilled"),
      JSON.stringify(raceSummary)
    ).toHaveLength(1);
    expect(
      race.filter((result) => result.status === "rejected"),
      JSON.stringify(raceSummary)
    ).toHaveLength(1);

    const rollbackContainer = `EG-SYN-${suffix}-ROLLBACK`;
    const rollbackView = await preview((await put(rollbackContainer, "rollback")).fileId, rollbackContainer);
    const rollbackPending = await prepare(rollbackView, `linked-${suffix}-rollback`);
    await approve(rollbackPending);
    await pool.query(
      `CREATE OR REPLACE FUNCTION hmd_force_linked_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_type='container-import-confirmed' THEN RAISE EXCEPTION 'forced HMD linked audit failure'; END IF; RETURN NEW; END $$`
    );
    await pool.query(
      "CREATE TRIGGER hmd_force_linked_audit_failure BEFORE INSERT ON intercompany_audit_events FOR EACH ROW EXECUTE FUNCTION hmd_force_linked_audit_failure()"
    );
    await expect(execute(rollbackView, rollbackPending, `linked-${suffix}-rollback`)).rejects.toThrow();
    expect((await pool.query("SELECT id FROM containers WHERE container_number=$1", [rollbackContainer])).rows).toEqual(
      []
    );
    await pool.query("DROP TRIGGER hmd_force_linked_audit_failure ON intercompany_audit_events");
    await pool.query("DROP FUNCTION hmd_force_linked_audit_failure() CASCADE");
    expect(await execute(rollbackView, rollbackPending, `linked-${suffix}-rollback`)).toMatchObject({
      status: "committed",
      replayed: false,
    });

    const inventoryAccountId = Number(
      (
        await pool.query(
          "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,'INVENTORY','Inventory','Current Asset','0',TRUE) RETURNING id",
          [world.destinationCompanyId]
        )
      ).rows[0].id
    );
    const localCashAccountId = Number(
      (
        await pool.query(
          "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,$2,'Synthetic local cash','Cash','0',TRUE) RETURNING id",
          [world.destinationCompanyId, `HMD-CASH-${suffix}`]
        )
      ).rows[0].id
    );
    const localAgentAccountId = Number(
      (
        await pool.query(
          "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,$2,'Synthetic customs agent','Liability','0',TRUE) RETURNING id",
          [world.destinationCompanyId, `HMD-AGENT-${suffix}`]
        )
      ).rows[0].id
    );
    const locationId = Number(
      (
        await pool.query(
          "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Synthetic destination warehouse') RETURNING id",
          [world.destinationCompanyId, `HMD-DST-${suffix}`]
        )
      ).rows[0].id
    );
    const foreignLocationId = Number(
      (
        await pool.query(
          "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Foreign source warehouse') RETURNING id",
          [world.sourceCompanyId, `HMD-SRC-${suffix}`]
        )
      ).rows[0].id
    );
    const tradeVersion = Number(
      (await pool.query("SELECT version FROM intercompany_trades WHERE id=$1", [tradeId])).rows[0].version
    );
    const receiptRequest = (
      targetTradeId: number,
      expectedVersion: number,
      requestKey: string,
      targetLocationId = locationId
    ) => ({
      tradeId: targetTradeId,
      expectedVersion,
      requestKey,
      postingDate: day,
      locationId: targetLocationId,
      inventoryAccountId,
      arrivalEvidence: `Synthetic warehouse arrival evidence ${requestKey}`,
      reason: `Receive approved synthetic linked container ${requestKey}`,
      confirmPhysicalArrival: true,
      confirmNoAdditionalUnpostedCharges: true,
      localCharges: [
        {
          kind: "duties" as const,
          description: "Synthetic customs duties",
          amount: "10.00",
          creditAccountId: localAgentAccountId,
        },
        {
          kind: "transport" as const,
          description: "Synthetic port to warehouse",
          amount: "5.00",
          creditAccountId: localCashAccountId,
        },
        {
          kind: "additional" as const,
          description: "Synthetic handling",
          amount: "2.75",
          creditAccountId: localCashAccountId,
        },
      ],
    });
    const receiptPreview = (request: ReturnType<typeof receiptRequest>) =>
      registry
        .call(service, "hmd-linked-token", "hmd_linked_receipt_preview", {
          companyId: world.sourceCompanyId,
          input: request,
        })
        .then((result) => result.data);
    const receiptPrepare = (view: { previewId: string; plan: { request: { requestKey: string } } }) =>
      registry.call(service, "hmd-linked-token", "hmd_linked_receipt_post_prepare", {
        companyId: world.sourceCompanyId,
        input: { previewId: view.previewId, plan: view.plan },
        idempotencyKey: view.plan.request.requestKey,
      });
    const receiptExecute = (
      view: { previewId: string; plan: { request: { requestKey: string } } },
      pending: { approvalId: string }
    ) =>
      registry.call(service, "hmd-linked-token", "hmd_linked_receipt_post_execute", {
        companyId: world.sourceCompanyId,
        input: { previewId: view.previewId, plan: view.plan },
        idempotencyKey: view.plan.request.requestKey,
        approvalId: pending.approvalId,
      });

    await expect(
      receiptPreview(receiptRequest(tradeId, tradeVersion, `receipt-${suffix}-foreign`, foreignLocationId))
    ).rejects.toThrow();
    const scopedView = await receiptPreview(receiptRequest(tradeId, tradeVersion, `receipt-${suffix}-scoped`));
    expect(scopedView.plan.canonicalPlan).toMatchObject({
      tradeId,
      sourceCompanyId: world.sourceCompanyId,
      destinationCompanyId: world.destinationCompanyId,
      destinationOrderId: expect.any(Number),
      locationId,
      inventoryAccountId,
      landedCost: "515.00",
      localChargeTotal: "17.75",
      inventoryValue: "532.75",
      journal: [
        expect.objectContaining({ accountId: inventoryAccountId, side: "debit", amount: "515.00" }),
        expect.objectContaining({
          accountId: world.accounts.destinationGitAccountId,
          side: "credit",
          amount: "515.00",
        }),
      ],
    });
    expect(scopedView.plan.canonicalPlan.sourceOrderNumbers).toEqual([`EG-A-${suffix}`, `EG-B-${suffix}`]);
    expect(scopedView.plan.canonicalPlan.rows).toEqual([
      expect.objectContaining({ stockItemId: world.stockItemId, quantity: "3.000", landedValue: "259.65" }),
      expect.objectContaining({ stockItemId: destinationSecondItemId, quantity: "2.000", landedValue: "273.10" }),
    ]);
    expect(scopedView.plan.canonicalPlan.chargeJournals).toEqual([
      expect.objectContaining({
        position: 0,
        debitAccountId: inventoryAccountId,
        creditAccountId: localAgentAccountId,
        amount: "10.00",
      }),
      expect.objectContaining({
        position: 1,
        debitAccountId: inventoryAccountId,
        creditAccountId: localCashAccountId,
        amount: "5.00",
      }),
      expect.objectContaining({
        position: 2,
        debitAccountId: inventoryAccountId,
        creditAccountId: localCashAccountId,
        amount: "2.75",
      }),
    ]);
    const scopedPending = await receiptPrepare(scopedView);
    await approve(scopedPending);
    const alteredReceipt = structuredClone(scopedView);
    alteredReceipt.plan.canonicalPlan.inventoryValue = "516.00";
    await expect(receiptExecute(alteredReceipt, scopedPending)).rejects.toThrow();
    const alteredCharge = structuredClone(scopedView);
    alteredCharge.plan.request.localCharges[0].amount = "11.00";
    await expect(receiptExecute(alteredCharge, scopedPending)).rejects.toThrow();
    await pool.query("UPDATE ledger_accounts SET active=FALSE WHERE id=$1", [localCashAccountId]);
    await expect(receiptExecute(scopedView, scopedPending)).rejects.toThrow();
    await pool.query("UPDATE ledger_accounts SET active=TRUE WHERE id=$1", [localCashAccountId]);
    await pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
      world.userId,
      world.sourceCompanyId,
    ]);
    await expect(receiptExecute(scopedView, scopedPending)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
      world.userId,
      world.sourceCompanyId,
    ]);
    await pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
      world.userId,
      world.destinationCompanyId,
    ]);
    await expect(receiptExecute(scopedView, scopedPending)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
      world.userId,
      world.destinationCompanyId,
    ]);
    await pool.query("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [
      approverId,
      world.destinationCompanyId,
    ]);
    await expect(receiptExecute(scopedView, scopedPending)).rejects.toThrow();
    await pool.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=$2", [
      approverId,
      world.destinationCompanyId,
    ]);

    const finalReceiptView = await receiptPreview(receiptRequest(tradeId, tradeVersion, `receipt-${suffix}-final`));
    const finalReceiptPending = await receiptPrepare(finalReceiptView);
    await approve(finalReceiptPending);
    const received = await receiptExecute(finalReceiptView, finalReceiptPending);
    expect(received).toMatchObject({ status: "committed", replayed: false });
    expect(await receiptExecute(finalReceiptView, finalReceiptPending)).toMatchObject({
      receiptId: received.receiptId,
      replayed: true,
    });
    const receiptReadback = await pool.query(
      `SELECT r.id,r.trade_id,r.location_id,r.inventory_account_id,r.git_account_id,r.landed_cost::text,r.local_charge_total::text,
        t.original_supplier_po_id,t.destination_po_id,
        COALESCE(sum(i.landed_value),0)::text AS allocated_value
       FROM intercompany_destination_receipts r
       JOIN intercompany_trades t ON t.id=r.trade_id
       JOIN intercompany_destination_receipt_items i ON i.receipt_id=r.id
       WHERE r.trade_id=$1
       GROUP BY r.id,t.original_supplier_po_id,t.destination_po_id`,
      [tradeId]
    );
    expect(receiptReadback.rows).toEqual([
      expect.objectContaining({
        trade_id: tradeId,
        location_id: locationId,
        inventory_account_id: inventoryAccountId,
        git_account_id: world.accounts.destinationGitAccountId,
        landed_cost: "515.00",
        local_charge_total: "17.75",
        allocated_value: "532.75",
      }),
    ]);
    expect(
      (
        await pool.query(
          "SELECT stock_item_id,quantity::text,total_value::text FROM inventory WHERE company_id=$1 AND location_id=$2 ORDER BY stock_item_id",
          [world.destinationCompanyId, locationId]
        )
      ).rows
    ).toEqual(
      [
        { stock_item_id: world.stockItemId, quantity: "3.000", total_value: "259.65" },
        { stock_item_id: destinationSecondItemId, quantity: "2.000", total_value: "273.10" },
      ].sort((a, b) => a.stock_item_id - b.stock_item_id)
    );
    expect(
      (
        await pool.query(
          `SELECT e.ledger_account_id,sum(e.debit_amount)::text AS debit,sum(e.credit_amount)::text AS credit
       FROM intercompany_destination_receipts r JOIN voucher_entries e ON e.voucher_id=r.receipt_voucher_id
       WHERE r.trade_id=$1 GROUP BY e.ledger_account_id ORDER BY e.ledger_account_id`,
          [tradeId]
        )
      ).rows
    ).toEqual(
      expect.arrayContaining([
        { ledger_account_id: inventoryAccountId, debit: "515.00", credit: "0.00" },
        { ledger_account_id: world.accounts.destinationGitAccountId, debit: "0.00", credit: "515.00" },
      ])
    );
    expect(
      (
        await pool.query(
          `SELECT c.position,c.kind,c.amount::text,v.company_id,v.voucher_type,
        max(CASE WHEN e.debit_amount>0 THEN e.ledger_account_id END) AS debit_account_id,
        max(CASE WHEN e.credit_amount>0 THEN e.ledger_account_id END) AS credit_account_id
       FROM intercompany_receipt_local_charge_vouchers c
       JOIN vouchers v ON v.id=c.voucher_id JOIN voucher_entries e ON e.voucher_id=v.id
       WHERE c.trade_id=$1 GROUP BY c.position,c.kind,c.amount,v.company_id,v.voucher_type ORDER BY c.position`,
          [tradeId]
        )
      ).rows
    ).toEqual([
      {
        position: 0,
        kind: "duties",
        amount: "10.00",
        company_id: world.destinationCompanyId,
        voucher_type: "Payment",
        debit_account_id: inventoryAccountId,
        credit_account_id: localAgentAccountId,
      },
      {
        position: 1,
        kind: "transport",
        amount: "5.00",
        company_id: world.destinationCompanyId,
        voucher_type: "Payment",
        debit_account_id: inventoryAccountId,
        credit_account_id: localCashAccountId,
      },
      {
        position: 2,
        kind: "additional",
        amount: "2.75",
        company_id: world.destinationCompanyId,
        voucher_type: "Payment",
        debit_account_id: inventoryAccountId,
        credit_account_id: localCashAccountId,
      },
    ]);
    expect(
      (
        await pool.query(
          `SELECT payload->>'landedCost' AS landed_cost,payload->>'localChargeTotal' AS local_charge_total,
        payload->>'inventoryValue' AS inventory_value,jsonb_array_length(payload->'localChargeVoucherIds') AS charge_vouchers,
        payload->>'noPropertiesStockCreated' AS no_properties_stock,
        payload->>'noAdditionalSupplierLiabilityCreated' AS no_supplier_liability
       FROM intercompany_audit_events WHERE event_key=$1`,
          [`ic-destination-stock-received:${receiptReadback.rows[0].id}`]
        )
      ).rows
    ).toEqual([
      {
        landed_cost: "515.00",
        local_charge_total: "17.75",
        inventory_value: "532.75",
        charge_vouchers: 3,
        no_properties_stock: "true",
        no_supplier_liability: "true",
      },
    ]);

    const raceTrade = await pool.query(
      "SELECT t.id,t.version FROM intercompany_trades t JOIN containers c ON c.id=t.physical_container_id WHERE c.container_number=$1",
      [raceContainer]
    );
    const raceTradeId = Number(raceTrade.rows[0].id),
      raceTradeVersion = Number(raceTrade.rows[0].version);
    const receiptRaceA = await receiptPreview(
      receiptRequest(raceTradeId, raceTradeVersion, `receipt-${suffix}-race-a`)
    );
    const receiptRaceB = await receiptPreview(
      receiptRequest(raceTradeId, raceTradeVersion, `receipt-${suffix}-race-b`)
    );
    const receiptRacePendingA = await receiptPrepare(receiptRaceA),
      receiptRacePendingB = await receiptPrepare(receiptRaceB);
    await approve(receiptRacePendingA);
    await approve(receiptRacePendingB);
    const receiptRace = await Promise.allSettled([
      receiptExecute(receiptRaceA, receiptRacePendingA),
      receiptExecute(receiptRaceB, receiptRacePendingB),
    ]);
    expect(receiptRace.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(receiptRace.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(
      (
        await pool.query("SELECT count(*)::int AS n FROM intercompany_destination_receipts WHERE trade_id=$1", [
          raceTradeId,
        ])
      ).rows[0].n
    ).toBe(1);
    expect(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=$1",
          [raceTradeId]
        )
      ).rows[0].n
    ).toBe(3);

    const rollbackTrade = await pool.query(
      "SELECT t.id,t.version FROM intercompany_trades t JOIN containers c ON c.id=t.physical_container_id WHERE c.container_number=$1",
      [rollbackContainer]
    );
    const rollbackTradeId = Number(rollbackTrade.rows[0].id),
      rollbackTradeVersion = Number(rollbackTrade.rows[0].version);
    const receiptRollbackView = await receiptPreview(
      receiptRequest(rollbackTradeId, rollbackTradeVersion, `receipt-${suffix}-rollback`)
    );
    const receiptRollbackPending = await receiptPrepare(receiptRollbackView);
    await approve(receiptRollbackPending);
    const balanceBeforeRollback = await pool.query(
      "SELECT stock_item_id,quantity::text,total_value::text FROM inventory WHERE company_id=$1 AND location_id=$2 ORDER BY stock_item_id",
      [world.destinationCompanyId, locationId]
    );
    await pool.query(
      `CREATE OR REPLACE FUNCTION hmd_force_linked_receipt_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_type='intercompany-destination-stock-received' THEN RAISE EXCEPTION 'forced HMD linked receipt audit failure'; END IF; RETURN NEW; END $$`
    );
    await pool.query(
      "CREATE TRIGGER hmd_force_linked_receipt_audit_failure BEFORE INSERT ON intercompany_audit_events FOR EACH ROW EXECUTE FUNCTION hmd_force_linked_receipt_audit_failure()"
    );
    await expect(receiptExecute(receiptRollbackView, receiptRollbackPending)).rejects.toThrow();
    expect(
      (await pool.query("SELECT id FROM intercompany_destination_receipts WHERE trade_id=$1", [rollbackTradeId])).rows
    ).toEqual([]);
    expect(
      (
        await pool.query("SELECT id FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=$1", [
          rollbackTradeId,
        ])
      ).rows
    ).toEqual([]);
    expect(
      (
        await pool.query(
          "SELECT id FROM accounting_posting_requests WHERE source_type='ic-linked-local-offload-charge' AND source_id LIKE $1",
          [`${rollbackTradeId}:%`]
        )
      ).rows
    ).toEqual([]);
    expect(
      (
        await pool.query(
          "SELECT stock_item_id,quantity::text,total_value::text FROM inventory WHERE company_id=$1 AND location_id=$2 ORDER BY stock_item_id",
          [world.destinationCompanyId, locationId]
        )
      ).rows
    ).toEqual(balanceBeforeRollback.rows);
    await pool.query("DROP TRIGGER hmd_force_linked_receipt_audit_failure ON intercompany_audit_events");
    await pool.query("DROP FUNCTION hmd_force_linked_receipt_audit_failure() CASCADE");
    expect(await receiptExecute(receiptRollbackView, receiptRollbackPending)).toMatchObject({
      status: "committed",
      replayed: false,
    });
  }, 120_000);
});
