/**
 * Undo of the container tracking import is kept in the database
 * (server/services/importUndoSnapshots.ts): stored with the import's own
 * changes, usable once, for 2 hours, by the company that imported.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { signInAdmin, type Agent } from "./helpers/routeCoverageSession";

const PREFIX = "impundo";
const URL = "/api/git/containers/import-excel";
const tag = Date.now().toString(36).toUpperCase();
const FIRST = `UA${tag}`;
const SECOND = `UB${tag}`;
let ctx: TestContext;
let admin: Agent;

const upload = (rows: string[]) =>
  admin.post(URL).attach("file", Buffer.from(["Container No,Agent,Duty Fee", ...rows].join("\n")), {
    filename: "git.csv",
    contentType: "text/csv",
  });
const undo = (importId: string) => admin.post(`${URL}/undo`).send({ importId });

async function agents() {
  const { rows } = await pool.query<{ agent: string | null }>(
    "SELECT agent FROM containers WHERE company_id=$1 ORDER BY container_number",
    [ctx.companyId]
  );
  return rows.map((row) => row.agent);
}
async function snapshots() {
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM import_undo_snapshots WHERE company_id=$1", [
    ctx.companyId,
  ]);
  return rows.map((row) => row.id);
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  admin = await signInAdmin(ctx, PREFIX);
  const supplier = await pool.query<{ id: number }>(
    "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Supplier','s@example.test') RETURNING id",
    [ctx.companyId, `S-${tag}`]
  );
  for (const number of [FIRST, SECOND]) {
    await pool.query(
      `INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,agent)
       VALUES($1,$2,$3,'2026-01-10','OTW','Before')`,
      [ctx.companyId, number, supplier.rows[0].id]
    );
  }
}, 60000);

afterAll(async () => {
  await pool.query("DELETE FROM containers WHERE company_id=$1", [ctx.companyId]);
  await pool.query("DELETE FROM suppliers WHERE company_id=$1", [ctx.companyId]);
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60000);

describe("tracking import undo", () => {
  it("restores the value before the import when a container is listed twice, and works once", async () => {
    const res = await upload([`${FIRST},One,`, `${FIRST},Two,`, `${SECOND},Three,`]);
    expect(res.body).toMatchObject({ updated: 3, errors: [] });
    expect(await agents()).toEqual(["Two", "Three"]);
    const answers = await Promise.all([undo(res.body.importId), undo(res.body.importId)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 404]);
    expect(await agents()).toEqual(["Before", "Before"]);
    expect(await snapshots()).toEqual([]);
  });

  it("changes nothing when a row fails while saving", async () => {
    await pool.query(
      `CREATE FUNCTION impundo_refuse() RETURNS trigger LANGUAGE plpgsql AS
       $$ BEGIN IF NEW.agent = 'Refuse' THEN RAISE EXCEPTION 'refused by test'; END IF; RETURN NEW; END $$`
    );
    await pool.query(
      "CREATE TRIGGER impundo_refuse BEFORE UPDATE ON containers FOR EACH ROW EXECUTE FUNCTION impundo_refuse()"
    );
    try {
      expect((await upload([`${FIRST},Saved,`, `${SECOND},Refuse,`])).status).toBe(500);
    } finally {
      await pool.query("DROP TRIGGER impundo_refuse ON containers");
      await pool.query("DROP FUNCTION impundo_refuse()");
    }
    expect(await agents()).toEqual(["Before", "Before"]);
    expect(await snapshots()).toEqual([]);
  });

  it("expires after 2 hours and is removed by the next import", async () => {
    const old = (await upload([`${FIRST},Old,`])).body.importId;
    await pool.query("UPDATE import_undo_snapshots SET created_at = now() - interval '2 hours' WHERE id=$1", [old]);
    expect((await undo(old)).status).toBe(404);
    expect(await agents()).toEqual(["Old", "Before"]);
    const next = (await upload([`${SECOND},New,`])).body.importId;
    expect(await snapshots()).toEqual([next]);
  });

  it("applies two sheets that list the same containers in opposite order", async () => {
    const [one, two] = await Promise.all([
      upload([`${FIRST},A,`, `${SECOND},A,`]),
      upload([`${SECOND},B,`, `${FIRST},B,`]),
    ]);
    expect([one.status, two.status]).toEqual([200, 200]);
    expect(new Set(await agents()).size).toBe(1);
  });
});
