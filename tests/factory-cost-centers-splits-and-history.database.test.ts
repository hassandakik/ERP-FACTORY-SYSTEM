/**
 * Cost centers of a factory: the tree of centers, splitting posted and
 * standalone expenses, automatic rules, budgets, reports with their downloads,
 * and allocating past expenses from a reviewed preview.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

const URL = "/api/factory/cost-centers";
const JUNE = "fromDate=2026-06-01&toDate=2026-06-30";

async function expense(w: FactoryWorld, account: number, cash: number, amount: string) {
  const line = (type: string, accountId: number) => ({ type, accountType: "ledger", accountId, amount });
  const { voucher } = await ok(w, "post", "/api/vouchers/journal", {
    voucherDate: "2026-06-10",
    entries: [line("DR", account), line("CR", cash)],
    notes: "Rent",
  });
  const rows = await w.q<{ id: number }>(`SELECT id FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`, [
    voucher.id,
  ]);
  return { voucher: Number(voucher.id), debit: rows[0].id, credit: rows[1].id };
}

const standalone = (w: FactoryWorld, amount: string) =>
  rowInserter(w.one)("factory_daybook_entries", {
    company_id: w.companyId,
    tx_type: "EXPENSE",
    tx_date: "2026-06-12",
    description: "Tea",
    amount_currency: amount,
    amount_usd: amount,
    currency_code: "USD",
    fx_rate_to_usd: "1",
  });

async function center(w: FactoryWorld, code: string, extra: object = {}): Promise<number> {
  const body = { code: `${w.tag}${code}`, name: code, ...extra };
  return (await ok(w, "post", URL, body, 201)).costCenter.id;
}

const reason = "Monthly review";

describe("cost centers", () => {
  it("form a tree and receive the splits of posted and standalone expenses", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledger(w, "1001", "Cash");
      const rent = await ledger(w, "5001", "Expense");
      const stock = await insert("ledger_accounts", {
        company_id: w.companyId,
        code: "FACTORY_WIP",
        name: "Work in progress",
        account_type: "Asset",
      });
      const parent = await center(w, "Head");
      const child = await center(w, "Shop", { parentId: parent });
      const closed = await center(w, "Old");
      await ok(w, "post", `${URL}/${closed}/archive`, {});
      await ok(w, "post", `${URL}/${closed}/archive`, {});
      const codes = async (query: string) => {
        const { costCenters } = await ok(w, "get", `${URL}${query}`);
        return costCenters.map((row: { id: number }) => row.id).sort((a: number, b: number) => a - b);
      };
      expect(await codes("")).toEqual([parent, child]);
      expect(await codes("?includeArchived=true")).toEqual([parent, child, closed]);

      const paid = await expense(w, rent, cash, "100");
      const made = await expense(w, stock, cash, "50");
      const tea = await standalone(w, "30");
      const part = (costCenterId: number, amount: string, costTreatment = "EXPENSE") => ({
        costCenterId,
        amountNative: amount,
        amountBase: amount,
        costTreatment,
      });
      const lines = (...splits: object[]) => ({ splits, reason });
      const entry = `${URL}/allocations/voucher_entry/${paid.debit}`;
      const daybook = `${URL}/allocations/factory_daybook/${tea}`;
      const refuse = (url: string, body: object, status: number, message: string): Reply => [
        "put",
        url,
        body,
        status,
        message,
      ];
      await expectReplies(w, [
        ["patch", `${URL}/${child}`, { parentId: closed }, 409, "Parent center is archived"],
        ["patch", `${URL}/${child}`, {}, 400, "No changes supplied"],
        ["post", URL, { code: "x1", name: "x", parentId: closed }, 409, "Parent center is archived"],
        ["post", URL, { code: `${w.tag}Head`, name: "x" }, 409, "Cost center or allocation already exists"],
        ["post", `${URL}/${parent}/archive`, {}, 409, "Archive active child centers first"],
        refuse(entry, lines(part(child, "10"), part(child, "5")), 400, "Duplicate cost center in split"),
        refuse(entry, lines(part(child, "10", "INVENTORY_COST")), 409, "Expense vs inventory classification"),
        refuse(entry, lines(part(child, "101")), 409, "Split exceeds source amount"),
        refuse(entry, lines({ ...part(child, "10"), amountBase: "9" }), 409, "Historical USD allocation"),
        refuse(entry, lines(part(closed, "10")), 409, "missing or archived cost center"),
        refuse(`${URL}/allocations/voucher_entry/${paid.credit}`, lines(part(child, "1")), 409, "not an expense"),
        refuse(`${URL}/allocations/voucher_entry/${MISSING_ID}`, lines(part(child, "1")), 404, "not found"),
        refuse(`${URL}/allocations/factory_daybook/${MISSING_ID}`, lines(part(child, "1")), 409, "Only truly"),
        refuse(`/api/cost-centers/allocations/factory_daybook/${tea}`, lines(part(child, "1")), 403, "Factory Mode"),
        refuse(
          `/api/cost-centers/allocations/voucher_entry/${made.debit}`,
          lines(part(child, "1", "INVENTORY_COST")),
          403,
          "Factory Mode"
        ),
        ["get", `${URL}/${child}/activity?fromDate=june`, null, 400, "Invalid activity start date"],
        ["get", `${URL}/${child}/activity?toDate=june`, null, 400, "Invalid activity end date"],
        ["get", `${URL}/${child}/activity?limit=101`, null, 400, "Invalid pagination"],
      ]);
      await ok(w, "put", entry, lines(part(child, "60"), part(parent, "40")));
      await ok(w, "put", entry, lines(part(child, "70")));
      await ok(w, "put", `${URL}/allocations/voucher_entry/${made.debit}`, lines(part(child, "50", "INVENTORY_COST")));
      await ok(w, "put", daybook, lines(part(parent, "30")));
      const { byTreatment } = await ok(w, "get", `${URL}/${child}/balance`);
      expect(byTreatment).toEqual([
        { costTreatment: "EXPENSE", amountBase: "70.000000", entryCount: 1 },
        { costTreatment: "INVENTORY_COST", amountBase: "50.000000", entryCount: 1 },
      ]);
      const { activity } = await ok(w, "get", `${URL}/${parent}/activity?fromDate=2026-06-01&toDate=2026-06-30`);
      expect(activity).toMatchObject([{ factoryDaybookEntryId: tea, factoryTxType: "EXPENSE", voucherId: null }]);
      await ok(w, "put", daybook, lines());
      expect((await ok(w, "get", daybook)).allocations ?? (await ok(w, "get", daybook)).splits).toEqual([]);
      const past = await ok(w, "get", `${daybook}/history`);
      expect(past.history.map((row: { action: string }) => row.action)).toEqual(["delete", "create"]);
      expect((await ok(w, "get", `${entry}/history?limit=1`)).history).toMatchObject([{ action: "update" }]);

      const keeper = { ...w, agent: await w.agentFor("Normal User") };
      expect([403, 404]).toContain((await keeper.agent.get(URL)).status);
    }));

  it("follow automatic rules, hold budgets and report by center with downloads", () =>
    withFactoryWorld(async (w) => {
      const cash = await ledger(w, "1001", "Cash");
      const rent = await ledger(w, "5001", "Expense");
      const [a, b] = [await center(w, "A"), await center(w, "B")];
      const rules = `${URL}/automation/rules`;
      const rule = (extra: object = {}, ...shares: [number, string][]) => ({
        sourceKind: "VOUCHER_ENTRY",
        ledgerAccountId: rent,
        splits: shares.map(([costCenterId, percent]) => ({ costCenterId, percent })),
        reason,
        ...extra,
      });
      const daily = { sourceKind: "FACTORY_DAYBOOK", ledgerAccountId: null, factoryTxType: "EXPENSE" };
      const bad = (body: object, status: number, message: string): Reply => ["put", rules, body, status, message];
      await expectReplies(w, [
        bad(rule({ ledgerAccountId: null }, [a, "10"]), 400, "Invalid source definition"),
        bad(rule({ ...daily, factoryTxType: null }, [a, "10"]), 400, "Invalid source definition"),
        bad(rule({ ...daily, sourceModule: "ERP" }, [a, "10"]), 400, "Invalid source definition"),
        bad(rule({}, [a, "10"], [a, "10"]), 400, "Duplicate cost center in automatic split"),
        bad(rule({}, [a, "60"], [b, "60"]), 400, "Split percentages must total at most 100%"),
        bad(rule({ ledgerAccountId: cash }, [a, "10"]), 409, "Select an active expense ledger account"),
        bad(rule({}, [MISSING_ID, "10"]), 409, "archived or belong to another company"),
        ["put", "/api/cost-centers/automation/rules", rule(daily, [a, "10"]), 403, "require Factory Mode"],
      ]);
      await ok(w, "put", rules, rule({}, [a, "60"], [b, "40"]));
      await ok(w, "put", rules, rule(daily, [a, "100"]));
      expect((await ok(w, "get", rules)).rules).toHaveLength(3);
      expect(JSON.stringify(await ok(w, "get", `${URL}/automation/accounts`))).toContain(String(rent));
      await ok(w, "get", `${URL}/automation/failures`);

      const paid = await expense(w, rent, cash, "100");
      await ok(w, "put", `${URL}/allocations/voucher_entry/${paid.debit}`, {
        splits: [{ costCenterId: a, amountNative: "60", amountBase: "60", costTreatment: "EXPENSE" }],
        reason,
      });
      const budget = `${URL}/budgets/${a}/2026-06`;
      expect(await ok(w, "get", `${budget}/history`)).toEqual({ history: [] });
      await ok(w, "put", budget, { amountUsd: 50, reason });
      await ok(w, "put", budget, { amountUsd: "80.5", notes: "More", reason });
      const { history } = await ok(w, "get", `${budget}/history`);
      expect(history.map((row: { action: string }) => row.action)).toEqual(["update", "create"]);
      expect((await ok(w, "get", `${URL}/budgets?${JUNE}`)).budgets).toMatchObject([
        { costCenterId: a, amountUsd: "80.500000", notes: "More" },
      ]);
      const report = `${URL}/reports/summary?${JUNE}`;
      const whole = await ok(w, "get", report);
      expect(whole.totals).toMatchObject({ expense: "60.000000", unallocated: "40.000000" });
      const one = await ok(w, "get", `${report}&costCenterId=${b}`);
      expect(one.centers.map((row: { costCenterId: number }) => row.costCenterId)).toEqual([b]);
      expect((await ok(w, "get", `${report}&treatment=INVENTORY_COST`)).totals.expense).toMatch(/^0/);
      const download = `${URL}/reports/export?${JUNE}`;
      for (const view of ["summary", "activity", "departments", "accounts", "months"]) {
        for (const format of ["csv", "xlsx", "pdf"]) {
          const file = await w.agent.get(`${download}&view=${view}&format=${format}`);
          expect(file.status, `${view} ${format} ${file.text}`).toBe(200);
          expect(file.headers["content-disposition"]).toContain(`.${format}`);
        }
      }
      const everyone = await w.agent.get(`${URL}/reports/consolidated/export?${JUNE}&format=pdf`);
      expect(everyone.headers["content-type"]).toContain("pdf");
      const wrong = (path: string, message: string): Reply => ["get", `${URL}${path}`, null, 400, message];
      await expectReplies(w, [
        wrong("/reports/summary?fromDate=2026-02-31&toDate=2026-03-01", "Invalid fromDate"),
        wrong("/reports/summary?fromDate=2026-07-01&toDate=2026-06-01", "fromDate must not be after toDate"),
        wrong("/reports/summary?fromDate=2010-07-01&toDate=2026-06-01", "Choose a date window"),
        wrong(`/reports/summary?${JUNE}&treatment=OTHER`, "Invalid cost treatment"),
        wrong(`/reports/summary?${JUNE}&costCenterId=x`, "Invalid ID"),
        wrong(`/reports/activity?${JUNE}&limit=201`, "Invalid pagination"),
        wrong(`/reports/consolidated/activity?${JUNE}&offset=-1`, "Invalid pagination"),
        wrong(`/reports/export?${JUNE}&format=doc`, "Invalid export request"),
        wrong(`/reports/consolidated/export?${JUNE}&format=csv&view=x`, "Invalid export request"),
        wrong(`/budgets/${a}/2026-13/history`, "Invalid budget month"),
        ["put", `${URL}/budgets/${a}/2026-13`, { amountUsd: "1", reason }, 400, "Invalid budget month"],
        ["put", budget, { reason }, 400, "Invalid nonnegative USD budget"],
        ["put", budget, { amountUsd: "1", reason: "x" }, 400, "Notes or audit reason is invalid"],
        ["put", budget, { amountUsd: "1", notes: "n".repeat(1201), reason }, 400, "Notes or audit reason is invalid"],
        [
          "put",
          `${URL}/budgets/${MISSING_ID}/2026-06`,
          { amountUsd: "1", reason },
          409,
          "Budget center must be active",
        ],
      ]);
    }));

  it("allocate past expenses only from the author's own preview, once", () =>
    withFactoryWorld(async (w) => {
      const cash = await ledger(w, "1001", "Cash");
      const rent = await ledger(w, "5001", "Expense");
      const [a, b] = [await center(w, "A"), await center(w, "B")];
      const paid = await expense(w, rent, cash, "100");
      const tea = await standalone(w, "30");
      const preview = `${URL}/historical/preview`;
      const plan = (extra: object = {}) => ({
        sourceKind: "VOUCHER_ENTRY",
        fromDate: "2026-06-01",
        toDate: "2026-06-30",
        splits: [
          { costCenterId: a, percent: "75" },
          { costCenterId: b, percent: "25" },
        ],
        reason,
        ...extra,
      });
      const daybook = { sourceKind: "FACTORY_DAYBOOK" };
      const share = (percent: string) => ({ costCenterId: a, percent });
      const bad = (extra: object, status: number, message: string): Reply => [
        "post",
        preview,
        plan(extra),
        status,
        message,
      ];
      const check = `${URL}/historical/reconciliation`;
      await expectReplies(w, [
        bad({ fromDate: "June" }, 400, "Enter a valid historical date range"),
        bad({ fromDate: "2019-01-01" }, 400, "Narrow the date range to five years or less"),
        bad({ ...daybook, ledgerAccountIds: [rent] }, 400, "do not have ledger account filters"),
        bad({ splits: [share("5"), share("5")] }, 400, "Each cost center can appear only once"),
        bad({ splits: [share("0")] }, 400, "Positive split percentages"),
        bad({ splits: [{ costCenterId: MISSING_ID, percent: "5" }] }, 409, "must be active and belong"),
        bad({ fromDate: "2025-06-01", toDate: "2025-06-30" }, 404, "No unallocated eligible expense debits"),
        ["post", "/api/cost-centers/historical/preview", plan(daybook), 403, "only in Factory Mode"],
        ["get", `/api/cost-centers/historical/reconciliation?${JUNE}&sourceKind=FACTORY_DAYBOOK`, null, 403],
        ["get", `${check}?${JUNE}`, null, 400, "Choose a historical source kind"],
        ["get", `${check}?sourceKind=VOUCHER_ENTRY`, null, 400, "Date range required"],
        ["get", `${check}?${JUNE}&sourceKind=VOUCHER_ENTRY&ledgerAccountIds=x`, null, 400, "Invalid expense account"],
        ["get", `${check}?${JUNE}&sourceKind=FACTORY_DAYBOOK&ledgerAccountId=${rent}`, null, 400, "cannot be filtered"],
      ]);
      const idOf = (body: { batchId?: string; id?: string; batch?: { id: string } }) =>
        String(body.batchId ?? body.id ?? body.batch?.id);
      const draft = async (extra: object = {}) => idOf(await ok(w, "post", preview, plan(extra), 201));
      const apply = (id: string, status: number, message?: string): Reply => [
        "post",
        `${URL}/historical/${id}/apply`,
        { confirmation: "APPLY" },
        status,
        message,
      ];
      const mine = await draft({ ledgerAccountId: rent });
      await expectReplies(w, [
        ["post", `${URL}/historical/${mine}/apply`, {}, 400, "Explicit APPLY confirmation"],
        apply("nothing", 400, "Invalid historical preview ID"),
        apply("00000000-0000-4000-8000-000000000000", 404, "Historical preview not found"),
        ["get", `${URL}/historical/00000000-0000-4000-8000-000000000000`, null, 404, "Historical batch not found"],
      ]);
      const other = { ...w, agent: await w.agentFor("Owner") };
      await expectReplies(other, [apply(mine, 403, "Only the original preview author")]);
      await expectReplies(w, [apply(mine, 200), apply(mine, 409, "already applied")]);
      const daily = await draft(daybook);
      await expectReplies(w, [apply(daily, 200)]);
      const splits = await w.q(
        `SELECT COALESCE(voucher_entry_id, factory_daybook_entry_id) AS source, trim_scale(amount_base)::text AS usd
         FROM cost_center_allocations WHERE company_id = $1 ORDER BY amount_base DESC`,
        [w.companyId]
      );
      expect(splits).toEqual([
        { source: paid.debit, usd: "75" },
        { source: paid.debit, usd: "25" },
        { source: tea, usd: "22.5" },
        { source: tea, usd: "7.5" },
      ]);
      expect(await ok(w, "get", `${check}?${JUNE}&sourceKind=FACTORY_DAYBOOK`)).toMatchObject({
        sourceCount: 1,
        postedUsd: "30.00",
        allocatedUsd: "30.000000",
        overallocatedSources: 0,
      });
      expect(await ok(w, "get", `${check}?${JUNE}&sourceKind=VOUCHER_ENTRY&ledgerAccountIds=${rent}`)).toMatchObject({
        sourceCount: 1,
        nativeCurrencies: [{ currency: "USD", sourceNative: expect.stringMatching(/^100\.0+$/) }],
      });
      await ok(w, "get", `${URL}/historical/${mine}`);
      expect(JSON.stringify(await ok(w, "get", `${URL}/historical/batches`))).toContain(daily);
    }));
});
