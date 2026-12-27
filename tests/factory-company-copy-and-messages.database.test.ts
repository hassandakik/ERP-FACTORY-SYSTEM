/** Copying a factory company from its export file, repairing cut-off user names, supervisor approval and staff messages. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-02-01";
const pass = "rolledback-pass-123";

const exported = (tag: string) => ({
  locations: [{ id: 2, code: `${tag}Y`, name: "Yard" }],
  ledger_accounts: [{ id: 10, code: `${tag}CASH`, name: "Cash", accountType: "Cash" }],
  customers: [{ id: 80, code: `${tag}CU`, legalName: "Buyer" }],
  factory_suppliers: [{ id: 110, name: "Supp" }],
  factory_categories: [{ id: 120, name: "Cat" }],
  factory_bale_products: [{ id: 130, code: `${tag}BP`, name: "Shirts", categoryId: 120 }],
  factory_containers: [{ id: 200, containerNumber: "C-200", supplierId: 110, createdAt: "2026-01-05T00:00:00.000Z" }],
  factory_raw_stock: [{ id: 210, containerId: 200, receivedKg: "100", usedKg: "40" }],
  factory_container_commissions: [
    { id: 220, containerId: 200, personName: "Agent", commissionRate: "1", commissionTotal: "9", ledgerAccountId: 10 },
  ],
  factory_offload_additional_charges: [
    { id: 230, containerId: 200, description: "Crane", amount: "7", ledgerAccountId: 10 },
  ],
  factory_duty_audit_log: [{ id: 240, containerId: 200, updatedByUserId: "someone" }],
  factory_mix_batches: [
    { id: 300, batchCode: `${tag}M1`, batchNumber: "1", totalWeightKg: "40" },
    { id: 301, batchCode: `${tag}M2`, batchNumber: "2", totalWeightKg: "5", carryForwardFromId: 300 },
  ],
  factory_mix_batch_sources: [{ id: 310, mixBatchId: 300, containerId: 200, supplierId: 110, weightKg: "40" }],
  factory_daily_usages: [{ id: 320, mixBatchId: 300, kgUsed: "12", date: DAY }],
  factory_pressing_batches: [
    { id: 330, mixBatchId: 300, productId: 130, finalizedLocationId: 2, createdBy: "someone" },
  ],
  factory_bales: [
    {
      id: 340,
      referenceNumber: `${tag}B1`,
      mixBatchId: 300,
      productId: 130,
      pressingBatchId: 330,
      erpLocationId: 2,
      weightKg: "12",
      finalizedBy: "someone",
    },
  ],
  factory_workers: [{ id: 400, fullName: "Worker" }],
  factory_payrolls: [
    {
      id: 410,
      workerId: 400,
      cashAccountId: 10,
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
      approvedBy: "someone",
    },
  ],
  factory_worker_documents: [{ id: 420, workerId: 400, fileName: "a.pdf", fileUrl: "/a.pdf", originalName: "a.pdf" }],
  factory_daybook_entries: [{ id: 430, description: "Fuel", txDate: DAY, txType: "EXPENSE", createdBy: "someone" }],
  factory_daybook_entry_edits: [{ id: 440, daybookEntryId: 430, reason: "typo", editedBy: "someone" }],
  factory_waste_entries: [{ id: 450, mixBatchId: 300, containerId: 200, supplierId: 110, date: DAY, kgWaste: "1.5" }],
  factory_bale_photos: [{ id: 460, baleId: 340, url: "/p.jpg", uploadedBy: "someone" }],
  factory_alerts: [{ id: 470, title: "Low", type: "STOCK" }],
  customer_proformas: [{ id: 500, customerId: 80, name: "Spring" }],
  customer_proforma_lines: [{ id: 510, proformaId: 500, articleCode: "A1", productName: "Shirts", pricePerBale: "30" }],
  customer_invoice_sequences: [{ id: 520 }],
  customer_orders: [
    {
      id: 530,
      customerId: 80,
      proformaIdUsed: 500,
      locationId: 2,
      orderDate: DAY,
      invoiceNumber: `${tag}I`,
      verifiedByUserId: "someone",
    },
  ],
  customer_order_lines: [
    {
      id: 540,
      orderId: 530,
      articleCode: "A1",
      baleName: "Shirts",
      pricePerBale: "30",
      totalPrice: "30",
      totalWeight: "12",
      weightPerBale: "12",
    },
  ],
  customer_order_bales: [
    { id: 550, orderId: 530, baleId: 340, locationId: 2, baleReference: `${tag}B1`, priceUsed: "30", weight: "12" },
  ],
  customer_order_charges: [{ id: 560, orderId: 530, name: "Freight", amount: "4" }],
  factory_daily_kpi_snapshots: [{ id: 600, date: DAY, topWorkerId: 400 }],
  factory_supplier_score_snapshots: [{ id: 610, supplierId: 110, fromDate: DAY, toDate: DAY }],
  factory_bale_cost_snapshots: [{ id: 620, baleId: 340 }],
  factory_container_profit_snapshots: [{ id: 630, containerId: 200 }],
  vouchers: [
    { id: 700, voucherNumber: `${tag}V`, voucherType: "Journal", voucherDate: DAY, totalAmount: "5", locationId: 2 },
  ],
  voucher_entries: [
    { id: 710, voucherId: 700, ledgerAccountId: 10, debitAmount: "5", creditAmount: "0", supplierId: 9 },
    { id: 711, voucherId: 700, ledgerAccountId: 10, debitAmount: "0", creditAmount: "5" },
  ],
});
const upload = (w: FactoryWorld, tables: object) =>
  w.agent
    .post("/api/factory/import-company-data")
    .attach("file", Buffer.from(JSON.stringify({ sourceCompanyId: 987650, tables })), "copy.json");

describe("copying a factory company", () => {
  it("brings in every working table with its links pointing at the new rows and the old users dropped", () =>
    withFactoryWorld(async (w) => {
      const tables = exported(w.tag);
      const done = await upload(w, tables);
      expect(done.status, done.text).toBe(200);
      const rowCounts = Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]));
      expect(done.body.details).toEqual(rowCounts);
      expect(done.body.totalRecords).toBe(Object.values(rowCounts).reduce((sum, n) => sum + n, 0));
      const [bale] = await w.q(
        `SELECT b.finalized_by, m.batch_code AS mix, p.name AS product, l.name AS yard, pb.mix_batch_id = m.id AS pressed_from_mix,
                c.container_number, s.name AS supplier, rs.used_kg
           FROM factory_bales b JOIN factory_mix_batches m ON m.id = b.mix_batch_id
           JOIN factory_bale_products p ON p.id = b.product_id JOIN locations l ON l.id = b.erp_location_id
           JOIN factory_pressing_batches pb ON pb.id = b.pressing_batch_id
           JOIN factory_mix_batch_sources ms ON ms.mix_batch_id = m.id JOIN factory_containers c ON c.id = ms.container_id
           JOIN factory_suppliers s ON s.id = c.supplier_id JOIN factory_raw_stock rs ON rs.container_id = c.id
          WHERE b.company_id = $1`,
        [w.companyId]
      );
      expect(bale).toEqual({
        finalized_by: null,
        mix: `${w.tag}M1`,
        product: "Shirts",
        yard: "Yard",
        pressed_from_mix: true,
        container_number: "C-200",
        supplier: "Supp",
        used_kg: "40.000",
      });
      const [order] = await w.q(
        `SELECT o.verified_by_user_id, c.legal_name, pf.name AS proforma, ob.bale_reference, b.company_id = o.company_id AS own_bale, ch.amount
           FROM customer_orders o JOIN customers c ON c.id = o.customer_id JOIN customer_proformas pf ON pf.id = o.proforma_id_used
           JOIN customer_order_bales ob ON ob.order_id = o.id JOIN factory_bales b ON b.id = ob.bale_id
           JOIN customer_order_charges ch ON ch.order_id = o.id WHERE o.company_id = $1`,
        [w.companyId]
      );
      expect(order).toMatchObject({
        verified_by_user_id: null,
        legal_name: "Buyer",
        proforma: "Spring",
        bale_reference: `${w.tag}B1`,
        own_bale: true,
      });
      expect(Number(order.amount)).toBe(4);
      expect(
        await w.q(
          `SELECT e.debit_amount, e.credit_amount, e.supplier_id FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id WHERE v.company_id = $1 ORDER BY e.id`,
          [w.companyId]
        )
      ).toEqual([
        { debit_amount: "5.00", credit_amount: "0.00", supplier_id: null },
        { debit_amount: "0.00", credit_amount: "5.00", supplier_id: null },
      ]);
      expect(
        await w.q(`SELECT record_identifier FROM audit_log WHERE company_id = $1 AND action = 'import'`, [w.companyId])
      ).toEqual([{ record_identifier: "company-data-import" }]);
      expect((await upload(w, tables)).body.message).toContain("already has data");
    }));

  it("keeps nothing of a file that fails part way, and refuses a second file", () =>
    withFactoryWorld(async (w) => {
      const broken = await upload(w, { ...exported(w.tag), factory_alerts: [{ id: 1, title: "No type" }] });
      expect(broken.status).toBe(400);
      expect(broken.body.message).toBe("A required value is missing: type.");
      expect(await w.q(`SELECT 1 FROM factory_containers WHERE company_id = $1`, [w.companyId])).toEqual([]);
      const two = await w.agent
        .post("/api/factory/import-company-data")
        .attach("file", Buffer.from("{}"), "a.json")
        .attach("file", Buffer.from("{}"), "b.json");
      expect(two.status).toBe(400);
      expect(two.body.code).toBe("INVALID_UPLOAD");
    }));
});

describe("repairing cut-off user names", () => {
  it("fills in the one user a cut-off id can mean and lists the rest", () =>
    withFactoryWorld(async (w) => {
      const user = async (id: string) => {
        await w.q(`INSERT INTO users (id, username, password) VALUES ($1, $2, 'x')`, [
          id,
          `${w.tag}-${id.slice(0, 5)}`,
        ]);
        await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Worker')`, [
          id,
          w.companyId,
        ]);
      };
      const [only, twinA, twinB] = ["98761-aaaa", "98762-bbbb", "98763-cccc"].map((id) => `${id}-${w.tag}`);
      for (const id of [only, twinA, twinB]) await user(id);
      const entry = (by: string) =>
        w.one(
          `INSERT INTO factory_daybook_entries (company_id, description, tx_date, tx_type, created_by) VALUES ($1, 'x', '2026-05-01', 'EXPENSE', $2) RETURNING id`,
          [w.companyId, by]
        );
      const bale = await w.one(
        `INSERT INTO factory_bales (company_id, reference_number) VALUES ($1, $2) RETURNING id`,
        [w.companyId, `${w.tag}B`]
      );
      const photo = (by: string) =>
        w.one(
          `INSERT INTO factory_bale_photos (company_id, bale_id, url, uploaded_by) VALUES ($1, $2, '/p', $3) RETURNING id`,
          [w.companyId, bale, by]
        );
      const [clear, twins, nobody] = [await entry("98761"), await entry("9876"), await entry("5550001")];
      const [clearPhoto, lostPhoto] = [await photo("98761"), await photo("5550001")];
      const repair = (body: object) => w.agent.post("/api/factory/admin/repair-truncated-user-attribution").send(body);
      const look = await repair({});
      expect(look.status, look.text).toBe(200);
      expect(look.body.dryRun).toBe(true);
      expect((await repair({ dryRun: false, confirmation: "yes" })).status).toBe(400);
      const written = async () =>
        [
          ...(await w.q(`SELECT id, created_by AS by FROM factory_daybook_entries WHERE company_id = $1 ORDER BY id`, [
            w.companyId,
          ])),
          ...(await w.q(`SELECT id, uploaded_by AS by FROM factory_bale_photos WHERE company_id = $1 ORDER BY id`, [
            w.companyId,
          ])),
        ].map((row) => [row.id, row.by]);
      expect(await written()).toContainEqual([clear, "98761"]);
      const done = await repair({ dryRun: false, confirmation: "REPAIR_TRUNCATED_USER_ATTRIBUTION" });
      expect(done.status, done.text).toBe(200);
      expect(await written()).toEqual([
        [clear, only],
        [twins, "9876"],
        [nobody, "5550001"],
        [clearPhoto, only],
        [lostPhoto, "5550001"],
      ]);
      const left = done.body.unresolved.map((row: { rowId: number; reason: string; matchingUserIds: string[] }) => [
        row.rowId,
        row.reason,
        row.matchingUserIds.length,
      ]);
      expect(left).toEqual([
        [twins, "AMBIGUOUS_COMPANY_USER_MATCH", 3],
        [nobody, "NO_COMPANY_USER_MATCH", 0],
        [lostPhoto, "NO_COMPANY_USER_MATCH", 0],
      ]);
    }));
});

describe("supervisor approval and container documents", () => {
  it("accepts only an active administrator's password", () =>
    withFactoryWorld(async (w) => {
      await w.agentFor("Manager");
      const verify = (username: string, password: string) =>
        w.agent.post("/api/factory/admin-verify").send({ username, password });
      expect((await verify("", "")).body.message).toBe("Username and password are required.");
      expect((await verify(`${w.tag}-nobody`, pass)).status).toBe(401);
      expect((await verify(w.username, "wrong")).status).toBe(401);
      const own = await verify(`${w.tag.toLowerCase()}_u1`, pass);
      expect(own.status).toBe(403);
      expect(own.body.message).toContain("do not belong to an admin");
      const granted = await verify(w.username, pass);
      expect(granted.body).toMatchObject({ success: true, adminUsername: w.username });
      await w.q(`UPDATE users SET active = false WHERE id = $1`, [w.userId]);
      const inactive = await verify(w.username, pass);
      expect(inactive.status).toBe(403);
      expect(inactive.body.message).toContain("inactive");
    }));

  it("serves a stored container document to its own company only", () =>
    withFactoryWorld(async (w) => {
      const type = await w.one(`INSERT INTO container_document_types (code, label) VALUES ($1, 'Bill') RETURNING id`, [
        w.tag,
      ]);
      const container = await w.one(
        `WITH created AS (INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2::varchar, $2::text, 'a@b.c') RETURNING id)
         INSERT INTO containers (company_id, container_number, supplier_id, import_date)
         SELECT $1::int, 'DOC1', id, '2026-05-01' FROM created RETURNING id`,
        [w.companyId, w.tag]
      );
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}O`]
      );
      const store = (key: string, companyId: number, data: string | null, mime: string) =>
        w.q(
          `INSERT INTO container_documents (company_id, container_id, doc_type_id, file_name, storage_key, file_data, mime_type) VALUES ($1, $2, $3, 'bill.txt', $4, $5, $6)`,
          [companyId, container, type, `container-docs/${w.tag}${key}`, data, mime]
        );
      const text = Buffer.from("weights").toString("base64");
      await store("a", w.companyId, text, "text/plain");
      await store("b", other, text, "text/plain");
      await store("c", w.companyId, null, "application/pdf");
      const open = (name: string) => w.agent.get(`/api/factory/uploads/container-docs/${name}`);
      const mine = await open(`${w.tag}a`);
      expect(mine.status).toBe(200);
      expect(mine.headers["content-disposition"]).toContain("attachment");
      expect(mine.text).toBe("weights");
      for (const refused of [`${w.tag}b`, `${w.tag}none`]) {
        const res = await open(refused);
        expect(res.status, refused).toBeGreaterThanOrEqual(403);
        expect(res.text).not.toContain("weights");
      }
      expect((await open(`${w.tag}c`)).status).toBe(404);
    }));
});

describe("staff messages", () => {
  it("shows typing, counts unread messages, marks them read and clears a conversation for one person at a time", () =>
    withFactoryWorld(async (w) => {
      const friend = await w.agentFor("Manager");
      const [{ id: friendId }] = await w.q<{ id: string }>(
        `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = 'Manager'`,
        [w.companyId]
      );
      const typing = (body: object) => w.agent.post("/api/chat/typing").send(body);
      const seen = async () => (await friend.get(`/api/chat/typing/${w.userId}`)).body.isTyping;
      expect((await typing({ receiverId: friendId, isTyping: true })).status).toBe(200);
      expect(await seen()).toBe(true);
      await typing({ receiverId: friendId, isTyping: false });
      expect(await seen()).toBe(false);
      const send = (body: object) => w.agent.post("/api/chat/messages").send(body);
      expect((await send({ receiverId: friendId })).status).toBe(400);
      const sent = await send({ receiverId: friendId, message: "Truck is here" });
      expect(sent.status, sent.text).toBe(200);
      expect(sent.body).toMatchObject({
        senderId: w.userId,
        receiverId: friendId,
        message: "Truck is here",
        readAt: null,
      });
      const unread = async () => (await friend.get("/api/chat/unread-count")).body.count;
      expect(await unread()).toBe(1);
      expect((await friend.post(`/api/chat/mark-read/${w.userId}`).send({})).status).toBe(200);
      expect(await unread()).toBe(0);
      const people: { id: string; isOnline: boolean }[] = (await w.agent.get("/api/chat/users")).body;
      expect(people.map((row) => row.id)).toContain(friendId);
      const talk = async () => (await friend.get(`/api/chat/conversations/${w.userId}`)).body;
      expect(JSON.stringify(await talk())).toContain("Truck is here");
      expect((await friend.delete(`/api/chat/messages/${w.userId}`)).status).toBe(200);
      expect(JSON.stringify(await talk())).not.toContain("Truck is here");

      const mine = async () => (await w.agent.get(`/api/chat/conversations/${friendId}`)).body;
      const stored = async () =>
        (await w.q(`SELECT id FROM direct_messages WHERE sender_id = $1 AND receiver_id = $2`, [w.userId, friendId]))
          .length;
      expect(JSON.stringify(await mine())).toContain("Truck is here");
      expect(await stored()).toBe(1);

      expect((await send({ receiverId: friendId, message: "Second truck" })).status).toBe(200);
      expect(JSON.stringify(await talk())).toContain("Second truck");
      expect(JSON.stringify(await talk())).not.toContain("Truck is here");
      expect(await unread()).toBe(1);

      expect((await w.agent.delete(`/api/chat/messages/${friendId}`)).status).toBe(200);
      expect(await mine()).toEqual([]);
      expect(JSON.stringify(await talk())).toContain("Second truck");
      expect(await stored()).toBe(1);

      expect((await friend.delete(`/api/chat/messages/${w.userId}`)).status).toBe(200);
      expect(await unread()).toBe(0);
      expect(await stored()).toBe(0);
    }));

  it("keeps shop till users out of stored files and supplier profit checks", () =>
    withFactoryWorld(async (w) => {
      const till = await w.agentFor("POS");
      for (const path of [
        "/api/files",
        "/api/file-folders",
        "/api/supplier-profit-check/location-groups",
        "/api/supplier-profit-check/otw-containers?supplierId=1",
        "/api/supplier-profit-check/po-overrides?supplierId=1",
      ]) {
        expect((await till.get(path)).status, path).toBe(403);
        // An administrator is let in; 404 only means the sample supplier does not exist.
        expect([200, 404], path).toContain((await w.agent.get(path)).status);
      }
    }));
});
