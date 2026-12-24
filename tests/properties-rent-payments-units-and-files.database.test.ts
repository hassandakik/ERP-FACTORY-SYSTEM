/**
 * Rent received by a properties company: part payments, prepayments, planned
 * payments, moving the money on to another company, former tenants, and the
 * files kept with a unit.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

const properties = { companyType: "properties" } as const;
const URL = "/api/properties/rental";
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = (offset: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)).toISOString().slice(0, 10);
};

function estate(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const unit = (unit_number: string, extra: object = {}) =>
    insert("property_units", {
      company_id: w.companyId,
      unit_number,
      unit_type: "WAREHOUSE",
      location_group: "Yard",
      module: "PROPERTIES",
      ...extra,
    });
  const contract = (unit_id: number, extra: object = {}) =>
    insert("property_contracts", {
      company_id: w.companyId,
      unit_id,
      tenant_name: "Ruth",
      start_date: monthStart(-2),
      rental_amount: "100",
      module: "PROPERTIES",
      status: "ACTIVE",
      currency: "USD",
      ...extra,
    });
  return { insert, unit, contract };
}

describe("rent payments", () => {
  it("fill the oldest months first, run into prepaid months and wait when planned", () =>
    withFactoryWorld(async (w) => {
      const { unit, contract } = estate(w);
      const cash = await ledger(w, "1001", "Cash");
      const shed = await unit("A1");
      const lease = await contract(shed);
      let request = 0;
      const pay = (amount: string, extra: object = {}) => ({
        contractId: lease,
        cashAccountId: cash,
        amount,
        paymentDate: today(),
        clientRequestId: `${w.tag}-r${(request += 1)}`,
        ...extra,
      });
      const refuse = (body: object, status: number, message: string): Reply => [
        "post",
        `${URL}/payments`,
        body,
        status,
        message,
      ];
      const box = await ok(w, "post", `${URL}/cashbox/ensure`, {});
      expect(box).toMatchObject({ code: "PROP-RENT-CASH", accountType: "Cash" });
      expect((await ok(w, "post", `${URL}/cashbox/ensure`, {})).id).toBe(box.id);
      await w.q("UPDATE ledger_accounts SET active = false WHERE id = $1", [box.id]);
      await expectReplies(w, [
        ["post", `${URL}/cashbox/ensure`, {}, 409, "already held by a deleted or incompatible account"],
        refuse(pay("5", { cashAccountId: null }), 400, "Choose a Properties account before receiving rent."),
        refuse(pay("5", { cashAccountId: MISSING_ID }), 400, "Choose an active account belonging to the current"),
        refuse(pay("5", { contractId: MISSING_ID }), 404, "Contract not found"),
        ["get", `${URL}/units/${MISSING_ID}/detail`, null, 404, "Unit not found"],
      ]);
      const months = async () => {
        const detail = await ok(w, "get", `${URL}/units/${shed}/detail`);
        return detail.ledger
          .map((row: { year: number; month: number; status: string; allPostedPaid: number }) => ({
            at: row.year * 12 + row.month,
            show: [row.status, row.allPostedPaid],
          }))
          .sort((a: { at: number }, b: { at: number }) => a.at - b.at)
          .map((row: { show: unknown[] }) => row.show);
      };
      expect(await months()).toEqual([
        ["DUE", 0],
        ["DUE", 0],
        ["DUE", 0],
      ]);
      await ok(w, "post", `${URL}/payments`, pay("40"));
      expect((await months())[0]).toEqual(["PARTIALLY_PAID", 40]);
      await ok(w, "post", `${URL}/payments`, pay("400"));
      expect(await months()).toEqual([
        ["PAID", 100],
        ["PAID", 100],
        ["PAID", 100],
        ["PREPAID", 100],
        ["PREPAID", 40],
      ]);
      const planned = pay("90", { paymentDate: monthStart(3), scheduleFuturePayment: true });
      const plan = await ok(w, "post", `${URL}/payments`, planned);
      expect(plan).toMatchObject({ scheduled: true, paymentDate: monthStart(3) });
      expect((await months()).flat()).toContain("SCHEDULED");
      const file = await w.agent.get(`${URL}/units/${shed}/statement/export`);
      expect([file.status, file.headers["content-type"]]).toEqual([200, expect.stringContaining("spreadsheet")]);
      const received = await w.q(
        `SELECT trim_scale(sum(e.debit_amount))::text AS cash FROM voucher_entries e
         JOIN vouchers v ON v.id = e.voucher_id AND v.deleted_at IS NULL WHERE e.ledger_account_id = $1`,
        [cash]
      );
      expect(received).toEqual([{ cash: "440" }]);
      const paid = async (query: string) => (await ok(w, "get", `${URL}/payments?${query}`)).length;
      expect(await paid("status=SCHEDULED")).toBeGreaterThan(0);
      expect(await paid("view=warehouse-reconciliation")).toBeGreaterThan(5);
      await expectReplies(w, [["get", `${URL}/payments?view=warehouse-balance-summary`, null, 404, "unavailable"]]);
    }, properties));

  it("pass on to the company the rule names, once, and leave shared factory leases alone", () =>
    withFactoryWorld(async (w) => {
      const { insert, unit, contract } = estate(w);
      const [till, other] = [await ledger(w, "1001", "Cash"), await ledger(w, "1002", "Cash")];
      const owner = await insert("companies", { code: `${w.tag}O`, name: `${w.tag} Owner`, company_type: "erp" });
      await insert("user_company_roles", { user_id: w.userId, company_id: owner, role: "Admin" });
      const safe = await insert("ledger_accounts", {
        company_id: owner,
        code: `${w.tag}SAFE`,
        name: "Safe",
        account_type: "Cash",
      });
      const rule = (source_cash_account_ids: number[]) =>
        insert("rental_auto_transfer_configs", {
          company_id: w.companyId,
          module: "ERP",
          enabled: true,
          dest_company_id: owner,
          dest_ledger_account_id: safe,
          source_cash_account_ids,
        });
      await rule([till]);
      const shed = await unit("A1");
      const lease = await contract(shed);
      const shop = await contract(await unit("S1", { module: "ERP" }), { module: "ERP" });
      const body = (cashAccountId: number, notes?: string) => ({
        contractId: shop,
        cashAccountId,
        amount: "100",
        paymentDate: today(),
        notes,
        clientRequestId: `${w.tag}-t${cashAccountId}`,
      });
      const moved = () =>
        w.q(`SELECT amount::text, description FROM inter_company_transfers WHERE to_company_id = $1 ORDER BY id`, [
          owner,
        ]);
      await ok(w, "post", "/api/erp/rental/payments", body(other));
      expect(await moved()).toEqual([]);
      const rent = await ok(w, "post", "/api/erp/rental/payments", body(till, "Bring to safe"));
      await ok(w, "post", "/api/erp/rental/payments", body(till, "Bring to safe"));
      const transfers = await moved();
      expect(transfers).toHaveLength(1);
      expect(transfers[0]).toMatchObject({ amount: "100.00" });
      const safeLines = await w.q(
        `SELECT trim_scale(debit_amount)::text AS dr, narration FROM voucher_entries WHERE ledger_account_id = $1`,
        [safe]
      );
      expect(safeLines).toMatchObject([{ dr: "100", narration: expect.stringContaining("Bring to safe") }]);
      await ok(w, "delete", `/api/erp/rental/payments/${rent.id}`);
      expect(await moved()).toEqual([]);
      const live = await w.q("SELECT id FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL", [owner]);
      expect(live).toEqual([]);

      const theirs = await unit("F1", { company_id: owner, module: "FACTORY" });
      const shared = await contract(theirs, {
        company_id: owner,
        module: "FACTORY",
        linked_company_id: w.companyId,
        is_internal: true,
      });
      await expectReplies(w, [
        [
          "post",
          `${URL}/payments`,
          { ...body(till), contractId: shared, clientRequestId: `${w.tag}-f` },
          403,
          "Factory Rentals",
        ],
      ]);
      const listed = await ok(w, "get", `${URL}/units`);
      expect(JSON.stringify(listed)).toContain("A1");

      const past = await contract(shed, { status: "ENDED", end_date: monthStart(-1), start_date: monthStart(-6) });
      const former = `${URL}/units/${shed}/detail?formerContractId=`;
      expect(JSON.stringify(await ok(w, "get", `${former}${past}`))).toContain("Ruth");
      await expectReplies(w, [
        ["get", `${former}x`, null, 400, "Invalid former contract id"],
        ["get", `${former}${lease}`, null, 404, "Former contract not found"],
      ]);
      expect(JSON.stringify(await ok(w, "get", `${URL}/units?history=ended`))).toContain("Ruth");
      const detail = await ok(w, "get", `${URL}/units/${shed}/detail`);
      expect(detail.pastContracts.map((row: { id: number }) => row.id)).toEqual([past]);
    }, properties));
});

describe("files kept with a unit", () => {
  it("are accepted by their real content, shown or downloaded, replaced and removed", () =>
    withFactoryWorld(async (w) => {
      const { unit } = estate(w);
      const shed = await unit("A1");
      const url = `${URL}/units/${shed}/documents`;
      const bytes = {
        pdf: Buffer.from("%PDF-1.7 lease"),
        png: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
        jpg: Buffer.from([0xff, 0xd8, 0xff, 1]),
        gif: Buffer.from("GIF89a...."),
        webp: Buffer.from("RIFF0000WEBPxx"),
        docx: Buffer.from([0x50, 0x4b, 0x03, 0x04, 1]),
        txt: Buffer.from("notes"),
      };
      const send = (name: string, data: Buffer) => w.agent.post(url).attach("file", data, name);
      const ids: Record<string, number> = {};
      for (const [ext, data] of Object.entries(bytes)) {
        const saved = await send(`lease.${ext}`, data);
        expect(saved.status, ext).toBe(201);
        ids[ext] = saved.body.id;
      }
      for (const name of ["x.pdf", "x.jpg", "x.png", "x.gif", "x.webp", "x.docx", "x.exe"]) {
        const refused = await send(name, Buffer.from("not what the name says"));
        expect([refused.status, refused.body.message], name).toEqual([
          400,
          "Unsupported, empty, invalid, or oversized file.",
        ]);
      }
      const opened = async (ext: string, query = "") => {
        const res = await w.agent.get(`${url}/${ids[ext]}/file${query}`);
        return `${res.status} ${String(res.headers["content-disposition"]).split(";")[0]}`;
      };
      expect(await opened("pdf")).toBe("200 inline");
      expect(await opened("pdf", "?download=1")).toBe("200 attachment");
      expect(await opened("docx")).toBe("200 attachment");
      const one = `${url}/${ids.pdf}`;
      const swapped = await w.agent.put(one).field("displayName", "New lease").attach("file", bytes.png, "new.png");
      expect(swapped.body).toMatchObject({ displayName: "New lease", originalName: "new.png" });
      const kept = await w.agent.put(one).attach("file", bytes.pdf, "again.pdf");
      expect(kept.body).toMatchObject({ displayName: "New lease", originalName: "again.pdf" });
      const lost = await w.agent.put(`${url}/${MISSING_ID}`).attach("file", bytes.pdf, "a.pdf");
      const elsewhere = `${URL}/units/${MISSING_ID}/documents`;
      const nowhere = await w.agent.post(elsewhere).attach("file", bytes.pdf, "a.pdf");
      const swapNowhere = await w.agent.put(`${elsewhere}/1`).attach("file", bytes.pdf, "a.pdf");
      const noFile = await w.agent.put(one).field("displayName", "Only a name");
      const wrongField = await w.agent.post(url).attach("other", bytes.pdf, "a.pdf");
      expect([lost.status, nowhere.status, swapNowhere.status, noFile.status, wrongField.status]).toEqual([
        404, 404, 404, 400, 400,
      ]);
      const listed = await ok(w, "get", url);
      expect([listed.documents.length, listed.canEdit, listed.canDelete]).toEqual([7, true, true]);
      await expectReplies(w, [
        ["delete", one, null, 200],
        ["delete", one, null, 404, "Document not found"],
        ["get", `${one}/file`, null, 404, "Document not found"],
        ["delete", `${elsewhere}/1`, null, 404, "Unit not found"],
        ["get", elsewhere, null, 404, "Unit not found"],
      ]);
    }, properties));
});
