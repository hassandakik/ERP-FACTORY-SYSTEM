/**
 * The location services (server/services/locations) called directly against
 * the real database: the archive (delete) refusals and its audit row, the
 * create/rename refusals, and the legacy WhatsApp group write when it clears
 * the group or is given a chat that is not a group (neither reaches Green API).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { archiveCompanyLocation } from "../server/services/locations/locationArchive";
import { createCompanyLocation, renameCompanyLocation } from "../server/services/locations/locationRecords";
import { LocationServiceError } from "../server/services/locations/locationServiceError";
import { updateLegacyLocationWhatsAppGroup } from "../server/services/locations/locationWhatsAppLegacyService";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { otherCompanyLocation } from "./helpers/routeCoverageSession";

const PREFIX = "locsvc";
const actor = { userId: "", username: "locsvc-tester" };
let ctx: TestContext;
let otherLocationId: number;

async function refusal(work: Promise<unknown>) {
  const error = await work.then(
    () => null,
    (caught: unknown) => caught
  );
  expect(error).toBeInstanceOf(LocationServiceError);
  const refused = error as LocationServiceError;
  return { status: refused.statusCode, body: refused.body() };
}

async function newLocation(name: string) {
  return createCompanyLocation({ companyId: ctx.companyId, body: { name }, actor });
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  actor.userId = ctx.userId;
  otherLocationId = (await otherCompanyLocation(PREFIX)).locationId;
}, 60000);

afterAll(async () => {
  await pool.query("DELETE FROM location_whatsapp_stock_reports WHERE company_id=$1", [ctx.companyId]);
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60000);

describe("archiveCompanyLocation", () => {
  const archive = (companyId: number | undefined, locationIdParam: string) =>
    archiveCompanyLocation({ companyId, locationIdParam, actor });

  it("refuses without a company, with a bad id, for a missing or foreign location", async () => {
    expect(await refusal(archive(undefined, "1"))).toEqual({ status: 400, body: { message: "No company selected" } });
    const invalid = await refusal(archive(ctx.companyId, "0"));
    expect(invalid).toMatchObject({ status: 400, body: { code: "INVALID_LOCATION_ID" } });
    expect(await refusal(archive(ctx.companyId, "999999999"))).toEqual({
      status: 404,
      body: { message: "Location not found" },
    });
    expect(await refusal(archive(ctx.companyId, String(otherLocationId)))).toEqual({
      status: 403,
      body: { message: "Access denied" },
    });
  });

  it("refuses a location that still holds stock, with the counts", async () => {
    const location = await newLocation("Stocked Depot");
    await pool.query(
      `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
       VALUES ($1, $2, $3, '4', '1', '4.00')`,
      [ctx.companyId, location.id, ctx.stockItemIds[0]]
    );
    expect(await refusal(archive(ctx.companyId, String(location.id)))).toEqual({
      status: 409,
      body: {
        message: "This location still has stock. Move or remove all stock before deleting the location.",
        inventoryRows: 1,
        inStockBales: 0,
        retailInventoryRows: 0,
        pendingSacks: 0,
      },
    });
    await pool.query("DELETE FROM inventory WHERE location_id=$1", [location.id]);
  });

  it("refuses nonzero retail stock even when positive and negative variant quantities offset", async () => {
    const location = await newLocation("Retail Stocked Depot");
    const product = await pool.query(
      "INSERT INTO retail_products (company_id, code, name) VALUES ($1, 'LOCSVC-RETAIL', 'Retail test') RETURNING id",
      [ctx.companyId]
    );
    const productId = product.rows[0].id;
    try {
      const variants = await pool.query(
        `INSERT INTO retail_product_variants (company_id, product_id, size, barcode)
         VALUES ($1, $2, 'S', 'LOCSVC-RETAIL-S'), ($1, $2, 'M', 'LOCSVC-RETAIL-M') RETURNING id`,
        [ctx.companyId, productId]
      );
      await pool.query(
        `INSERT INTO retail_variant_inventory (company_id, location_id, variant_id, quantity)
         VALUES ($1, $2, $3, 2), ($1, $2, $4, -2)`,
        [ctx.companyId, location.id, variants.rows[0].id, variants.rows[1].id]
      );
      expect(await refusal(archive(ctx.companyId, String(location.id)))).toMatchObject({
        status: 409,
        body: { retailInventoryRows: 2 },
      });
      const current = await pool.query("SELECT active, deleted_at FROM locations WHERE id=$1", [location.id]);
      expect(current.rows[0]).toEqual({ active: true, deleted_at: null });
      await pool.query("UPDATE retail_variant_inventory SET quantity=0 WHERE location_id=$1", [location.id]);
      expect(await archive(ctx.companyId, String(location.id))).toMatchObject({ id: location.id });
    } finally {
      await pool.query("DELETE FROM retail_products WHERE id=$1", [productId]);
    }
  });

  it("archives an empty location with its audit row, then treats it as gone", async () => {
    const location = await newLocation("Empty Depot");
    expect(await archive(ctx.companyId, String(location.id))).toEqual({ id: location.id, name: "Empty Depot" });
    const { rows } = await pool.query("SELECT active, deleted_at FROM locations WHERE id=$1", [location.id]);
    expect(rows[0].active).toBe(false);
    expect(rows[0].deleted_at).not.toBeNull();
    const audit = await pool.query(
      "SELECT user_id, username, changes FROM audit_log WHERE table_name='locations' AND action='delete' AND record_id=$1",
      [location.id]
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({ user_id: ctx.userId, username: "locsvc-tester" });
    expect(audit.rows[0].changes.active).toEqual({ old: true, new: false });
    expect((await refusal(archive(ctx.companyId, String(location.id)))).status).toBe(404);
  });
});

describe("createCompanyLocation and renameCompanyLocation", () => {
  it("refuses a create without a company", async () => {
    const refused = await refusal(createCompanyLocation({ companyId: undefined, body: { name: "X" }, actor }));
    expect(refused).toEqual({ status: 400, body: { message: "No company selected" } });
  });

  it("refuses a rename with a bad id, a foreign location or a WhatsApp field", async () => {
    const rename = (locationIdParam: string, body: Record<string, unknown>) =>
      renameCompanyLocation({ companyId: ctx.companyId, locationIdParam, body, actor });
    expect(await refusal(rename("abc", { name: "x" }))).toMatchObject({
      status: 400,
      body: { code: "INVALID_LOCATION_ID" },
    });
    expect((await refusal(rename(String(otherLocationId), { name: "x" }))).status).toBe(403);
    expect((await refusal(rename(String(ctx.locationId), { name: "x", whatsappGroupName: "g" }))).body).toEqual({
      message: "Use the location WhatsApp settings endpoint to change WhatsApp reporting configuration",
    });
  });
});

describe("updateLegacyLocationWhatsAppGroup", () => {
  const legacy = (locationIdParam: string, body: Record<string, unknown>) =>
    updateLegacyLocationWhatsAppGroup({ companyId: ctx.companyId, locationIdParam, body, actor });

  it("refuses a chat that is not a group before reaching Green API", async () => {
    const location = await newLocation("Legacy Refused");
    expect(await refusal(legacy(String(location.id), { whatsappGroupChatId: "243810000001@c.us" }))).toEqual({
      status: 400,
      body: { message: "A WhatsApp group must be selected" },
    });
    expect((await refusal(legacy("abc", { whatsappGroupChatId: null }))).body).toMatchObject({
      code: "INVALID_LOCATION_ID",
    });
    expect((await refusal(legacy(String(otherLocationId), { whatsappGroupChatId: null }))).status).toBe(403);
  });

  it("clears the group, renames, turns reports off and audits the change", async () => {
    const location = await newLocation("Legacy Depot");
    await pool.query(
      `INSERT INTO location_whatsapp_stock_reports(location_id,company_id,whatsapp_group_chat_id,whatsapp_group_name,enabled)
       VALUES($1,$2,'1203630001@g.us','Old Group',true)`,
      [location.id, ctx.companyId]
    );
    const updated = await legacy(String(location.id), { name: " Legacy Renamed ", whatsappGroupChatId: "" });
    expect(updated).toMatchObject({
      id: location.id,
      name: "Legacy Renamed",
      whatsappGroupChatId: null,
      whatsappGroupName: null,
      whatsappStockReportsEnabled: false,
    });
    const report = await pool.query(
      "SELECT whatsapp_group_chat_id, enabled FROM location_whatsapp_stock_reports WHERE location_id=$1",
      [location.id]
    );
    expect(report.rows[0]).toEqual({ whatsapp_group_chat_id: null, enabled: false });
    const audit = await pool.query(
      "SELECT changes FROM audit_log WHERE action='update_location_whatsapp_group_legacy' AND record_id=$1",
      [location.id]
    );
    expect(audit.rows[0].changes).toMatchObject({
      name: { old: "Legacy Depot", new: "Legacy Renamed" },
      whatsappGroupChatId: { old: "1203630001@g.us", new: null },
      enabled: { old: true, new: false },
    });
  });
});
