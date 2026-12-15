import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { draftCatalog } from "../../server/services/sales-transfer/draftCatalog.ts";
import { draftInput, saveDraft } from "../../server/services/sales-transfer/saveDraft.ts";
import { quote } from "../../shared/salesTransferDraft.ts";
import { allPositive, calculate, newDraft } from "../../client/src/pages/vouchers/sales-transfer/draftModel.ts";

test("draft quantities and costs in a disposable migrated database", async (t) => {
  const connectionString = process.env.SALES_TRANSFER_TEST_URL;
  assert.match(connectionString ?? "", /^postgres(?:ql)?:\/\/[^/]+\/sales_transfer_test\w*$/);
  const tx = new pg.Client({ connectionString });
  await tx.connect();
  t.after(async () => {
    await tx.query("ROLLBACK");
    await tx.end();
  });
  await tx.query(readFileSync(new URL("./fixtures/sales-transfer-orders.sql", import.meta.url), "utf8"));
  await tx.query(`
    INSERT INTO stock_items(id,company_id,code,name,uom) VALUES (905,901,'NEG','Negative','bale'),(906,901,'ZERO','Zero','bale');
    INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,total_value,average_rate)
      VALUES(901,901,901,3,10,3.3333333),(901,904,901,2,80,40),(901,901,905,-1,-25,25),(901,901,906,0,0,0);
    INSERT INTO stock_item_code_aliases(company_id,stock_item_id,alias_code) VALUES (901,901,'ALTMIX');
  `);
  const scope = {
    userId: "kol-test",
    source: 901,
    companies: [901, 902, 903],
    locationId: null,
    privileged: false,
    costs: true,
    canExport: true,
  };
  const catalog = await draftCatalog(tx, scope);
  const draft = { ...newDraft(catalog), supplier: 901, quantities: { "901/901": "2", "904/901": "1" } };
  const { quantities, number, ...fields } = draft;
  const preview = calculate(catalog, draft);
  const input = draftInput.body.parse({ ...fields, source: 901, lines: preview.lines });
  const save = (changes = {}, access = scope) => saveDraft(tx, access, { ...input, ...changes });
  const stock = async () => (await tx.query("SELECT * FROM inventory WHERE company_id=901 ORDER BY id")).rows;
  const original = await stock();

  await t.test("catalog scopes, aliases, hidden values and no zero stock", async () => {
    assert.equal(catalog.inventory.length, 3);
    assert.deepEqual(catalog.inventory[0].aliases, ["ALTMIX"]);
    const restricted = await draftCatalog(tx, { ...scope, costs: false, locationId: 904 });
    assert.equal(restricted.inventory.length, 1);
    assert.equal(restricted.inventory[0].value, null);
    assert.equal(restricted.locations.length, 1);
    assert.deepEqual(
      catalog.suppliers.map((s) => s.id),
      [901],
    );
    assert.equal(catalog.properties[0].id, 902);
    assert.equal(catalog.destinations[0].id, 903);
  });

  await t.test("same item, two average costs and cent-exact partial relief", async () => {
    assert.equal(preview.amount, "46.67");
    assert.equal(preview.quantity, "3.000");
    assert.equal(quote({ ...catalog.inventory[0], available: "2.000", value: "0.05" }, "1").amount, "0.02");
    assert.equal((await save()).version, 1);
    assert.equal((await save()).replayed, true);
    const saved = (await draftCatalog(tx, scope)).drafts;
    assert.equal(saved.length, 1);
    assert.equal(saved[0].lines.length, 2);
    const result = await tx.query("SELECT goods_value FROM sales_transfer_revisions WHERE order_id=$1", [input.id]);
    assert.equal(result.rows[0].goods_value, "46.67");
  });

  await t.test("no tampered costs, unsupported sources, repeated rows or stock overdraw", async () => {
    assert.equal(draftInput.body.safeParse({ ...input, action: "confirm" }).success, false);
    assert.equal(draftInput.body.safeParse({ ...input, lines: [{ ...input.lines[0], rate: "0" }] }).success, false);
    await assert.rejects(save({ supplier: 903 }), /accessible/);
    await assert.rejects(save({}, { ...scope, companies: [901, 902] }), /accessible/);
    await assert.rejects(save({ source: 903 }), /company changed/);
    await assert.rejects(save({ lines: [input.lines[0], input.lines[0]] }), /repeated/);
    await assert.rejects(save({ lines: [{ ...input.lines[0], value: "11.00" }] }), /changed/);
    await assert.rejects(save({ lines: [{ ...input.lines[0], quantity: "4" }] }), /quantity/);
    await assert.rejects(save({ version: 1 }, { ...scope, userId: "another" }), /unavailable/);
    assert.equal((await draftCatalog(tx, { ...scope, locationId: 904 })).drafts.length, 0);
  });

  await t.test("multiple drafts and entire location exclude negatives and reject partial lists", async () => {
    const entire = { ...newDraft(catalog), entire: 901, supplier: 901, quantities: allPositive(catalog, 901) };
    const all = calculate(catalog, entire);
    assert.equal(all.lines.length, 1);
    assert.equal(all.amount, "10.00");
    await assert.rejects(save({ entire: 901, id: entire.id, lines: [input.lines[0]] }), /changed/);
    await save({ entire: 901, id: entire.id, lines: all.lines });
    assert.equal((await draftCatalog(tx, scope)).drafts.length, 2);
    await assert.rejects(save({ version: 1, requestKey: randomUUID(), entire: 901 }), /unavailable/);
    await tx.query("SAVEPOINT added_stock");
    await tx.query("UPDATE inventory SET quantity=1,total_value=10 WHERE stock_item_id=906");
    await assert.rejects(save({ entire: 901, id: randomUUID(), lines: all.lines }), /additional/);
    await tx.query("ROLLBACK TO added_stock");
  });

  await t.test("editing appends history and leaves stock and vouchers unchanged", async () => {
    const next = { version: 1, requestKey: randomUUID(), note: "Revised quantities", lines: [input.lines[1]] };
    assert.equal((await save(next)).version, 2);
    await assert.rejects(save({ ...next, requestKey: randomUUID() }), /Stale/);
    const latest = (await draftCatalog(tx, scope)).drafts.find((d) => d.id === draft.id);
    assert.equal(latest.lines.length, 1);
    assert.equal(latest.note, next.note);
    assert.deepEqual(await stock(), original);
    assert.equal((await tx.query("SELECT FROM vouchers WHERE company_id=901")).rowCount, 2);
    assert.equal((await tx.query("SELECT FROM sales_transfer_links")).rowCount, 0);
    await tx.query("SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED");
  });
  await t.test("one large whole-location draft holds every positive row beyond 3,000", async () => {
    await tx.query(`
      INSERT INTO stock_items(id,company_id,code,name,uom)
        SELECT n,901,'M'||n,'Mix '||n,'bale' FROM generate_series(10000,12999) n;
      INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,total_value,average_rate)
        SELECT 901,901,n,1,5,5 FROM generate_series(10000,12999) n;
    `);
    const data = await draftCatalog(tx, scope);
    const large = { ...draft, entire: 901, id: randomUUID(), quantities: allPositive(data, 901) };
    const complete = calculate(data, large);
    assert.equal(complete.amount, "15010.00");
    assert.equal(complete.lines.length, 3001);
    await save({ id: large.id, entire: 901, lines: complete.lines });
    const saved = (await draftCatalog(tx, scope)).drafts.find((d) => d.id === large.id);
    assert.equal(saved.lines.length, 3001);
    await tx.query("SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED");
  });
});
