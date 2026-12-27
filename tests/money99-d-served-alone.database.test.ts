/** Routes that another route or guard normally answers first: on their own they must hold the same rule. */
import ExcelJS from "exceljs";
import type { Express } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registerSalaryAdvanceWriteRoutes } from "../server/routes/employees/registerSalaryAdvanceWriteRoutes";
import { registerBaleLedgerDetailsRoute } from "../server/routes/factory/employee-pos/registerBaleLedgerDetailsRoute";
import { registerBaleLedgerRoute } from "../server/routes/factory/employee-pos/registerBaleLedgerRoute";
import { registerStockAllocationV3LoadBaleRoutes } from "../server/routes/factory/stock-allocation-v3/registerStockAllocationV3LoadBaleRoutes";
import { registerSilentTransferUploadRoutes } from "../server/routes/import/registerSilentTransferUploadRoutes";
import { loadCompanyStockAndPayrollBalances } from "../server/services/ledger/initialize-balancesTotals";
import { registerLedgerAccountReadRoutes } from "../server/routes/ledger/reads";
import { registerPayrollPreviewExcelRoutes } from "../server/routes/payroll/core/registerPayrollPreviewExcelRoutes";
import { registerLocationMonthlySummaryRoutes } from "../server/routes/stock-summary-location/monthly-summary";
import { registerStockItemDetailRoutes } from "../server/routes/stock/groups-items/item-detail";
import { registerStockTransferOrderWaApprovalWebhookRoutes } from "../server/routes/stockTransferOrderWaApprovalWebhookRoutes";
import { registerAdminPostUpdateStockTransferRevisionRoute } from "../server/routes/vouchers/adminPostUpdateStockTransferRevisionRoute";
import { registerVoucherExactReversalRoute } from "../server/routes/vouchers/voucherExactReversalRoute";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { ledgerOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { repliesAlone, strangerCompany } from "./helpers/money99dAlone";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

const DAY = "2026-05-04";
const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

afterEach(() => {
  vi.unstubAllEnvs();
});

async function sheet(rows: (string | number)[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Sheet1").addRows(rows);
  return Buffer.from(await book.xlsx.writeBuffer());
}

describe("records of another company", () => {
  it("are not opened: account, item and shop", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const other = await strangerCompany(w);
      const theirs = { company_id: other, code: `${w.tag}T`, name: "Theirs" };
      const account = await s.insert("ledger_accounts", { ...theirs, account_type: "Cash" });
      const item = await s.insert("stock_items", { ...theirs, uom: "PCS" });
      const place = await s.insert("locations", theirs);
      const own = await s.item("Own");
      await repliesAlone(w, registerLedgerAccountReadRoutes, [
        [`get /api/ledger-accounts/${account}`, null, 404, "Ledger account not found"],
      ]);
      await repliesAlone(w, registerStockItemDetailRoutes, [
        [`get /api/stock-items/${item}`, null, 403, "Access denied: Stock item belongs to a different company"],
      ]);
      const month = (location: number, stockItem: number) =>
        `get /api/locations/${location}/stock-items/${stockItem}/monthly-summary` as const;
      await repliesAlone(w, registerLocationMonthlySummaryRoutes, [
        [month(place, own), null, 404, "Location not found"],
        [month(w.locationId, item), null, 404, "Stock item not found"],
      ]);
    }));
});

describe("a failing database", () => {
  const failing = async (
    w: FactoryWorld,
    register: (app: Express) => void,
    table: RegExp,
    send: (agent: ReturnType<typeof routeAlone>) => PromiseLike<{ status: number }>
  ) => (await whileFailing(w, table, () => send(routeAlone(w, register)))).status;

  it("is reported by the bale ledger, the load scan and the payroll sheet", () =>
    withFactoryWorld(async (w) => {
      const rows = { periodStart: DAY, periodEnd: DAY, rows: [] };
      expect([
        await failing(w, registerBaleLedgerRoute, /factory_/, (app) => app.get("/api/factory/bale-ledger")),
        await failing(w, registerBaleLedgerDetailsRoute, /factory_/, (app) =>
          app.get("/api/factory/bale-ledger/details?section=currentStock")
        ),
        await failing(w, registerStockAllocationV3LoadBaleRoutes, /factory_v3_loads/, (app) =>
          app.post("/api/factory/v3/loads/1/bales").send({ scanCode: "B1" })
        ),
        await failing(w, registerPayrollPreviewExcelRoutes, /"companies"/, (app) =>
          app.post("/api/factory/payrolls/preview-excel").send(rows)
        ),
      ]).toEqual([500, 500, 500, 500]);
    }));

  it("is reported by a silent transfer sheet and by an exact reversal, which stores nothing", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const shop = await s.place("Shop");
      const file = await sheet([
        ["Barcode", "Quantity"],
        ["B1", 2],
      ]);
      expect([
        await failing(w, registerSilentTransferUploadRoutes, /"stock_items"/, (app) =>
          app
            .post("/api/inventory/silent-transfer/parse")
            .field("sourceLocationId", String(w.locationId))
            .field("destinationLocationId", String(shop))
            .attach("file", file, "transfer.xlsx")
        ),
        await failing(w, registerVoucherExactReversalRoute, /from "vouchers"/i, (app) =>
          app.post("/api/vouchers/1/exact-reversal").send({ reversalDate: DAY })
        ),
        await failing(w, registerAdminPostUpdateStockTransferRevisionRoute, /stock_transfer_vouchers/, (app) =>
          app.post("/api/stock-transfers/1/revisions").send({
            items: [
              { stockItemId: 1, stockItemName: "Bale", sourceLocationId: 1, originalQuantity: 2, newQuantity: 1 },
            ],
          })
        ),
      ]).toEqual([500, 500, 500]);
      expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toEqual([]);
    }));

  it("asks the WhatsApp provider to send an approval again", () =>
    erp(async (w) => {
      vi.stubEnv("STO_WA_GREEN_API_WEBHOOK_TOKEN", "t".repeat(40));
      const reply = {
        typeWebhook: "incomingMessageReceived",
        instanceData: { idInstance: 1100000001, typeInstance: "whatsapp" },
        senderData: { chatId: "120363000000000001@g.us", sender: "26097000001@c.us" },
        idMessage: "ABCDEF0123456789",
        timestamp: 1780000000,
        messageData: {
          typeMessage: "quotedMessage",
          extendedTextMessageData: { text: "DONE", stanzaId: "ABCDEF9876543210" },
        },
      };
      const res = await whileFailing(w, /./, () =>
        routeAlone(w, registerStockTransferOrderWaApprovalWebhookRoutes)
          .post("/api/stock-transfer-order/wa-approval/webhook")
          .set("Authorization", `Bearer ${"t".repeat(40)}`)
          .send(reply)
      );
      expect([res.status, res.body.code]).toEqual([503, "STO_WA_WEBHOOK_TEMPORARILY_UNAVAILABLE"]);
      expect(res.headers["retry-after"]).toBe("30");
    }));
});

describe("a salary advance", () => {
  it("resent with the same request returns the advance that was already paid", () =>
    erp(async (w) => {
      const employee = await rowInserter(w.one)("employees", {
        company_id: w.companyId,
        code: `${w.tag}E`,
        first_name: "Ann",
        last_name: "Clerk",
        join_date: "2026-01-01",
      });
      const body = {
        employeeId: employee,
        amount: "25.00",
        advanceDate: DAY,
        cashAccountId: await ledgerOf(w, "TILL", "Cash"),
        clientRequestId: `${w.tag}-advance-1`,
      };
      const pay = () => routeAlone(w, registerSalaryAdvanceWriteRoutes).post("/api/salary-advances").send(body);
      const first = await pay();
      expect(first.status, first.text).toBe(201);
      expect((await pay()).body.id).toBe(first.body.id);
      expect(await w.q("SELECT id FROM salary_advances WHERE employee_id = $1", [employee])).toHaveLength(1);
      expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toHaveLength(1);
    }));
});

describe("company stock figures", () => {
  it("count consumption and production, and the matching side of a mixed adjustment", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      const line = (quantity: string, total: string) => ({ item, quantity, rate: "5", total });
      await s.adjustment("Consumption", line("2", "10"));
      await s.adjustment("Production", line("4", "20"));
      await s.adjustment("Mixed", line("-1", "5"));
      await s.adjustment("Mixed", line("3", "15"));
      const figures = await loadCompanyStockAndPayrollBalances(w.companyId);
      expect(figures).toMatchObject({ consumptionBalance: 15, productionBalance: 35 });
    }));

  it("combine every location of an item on request", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      await s.hold(w.locationId, item, "10", "5", "50");
      await s.hold(await s.place("Shop"), item, "10", "7", "70");
      const page = await ok(w, "get", "/api/inventory?profile=combined");
      expect(page).toMatchObject({ page: 1, total: 1 });
      const [row] = page.data;
      expect([row.quantity, row.averageRate, row.totalValue].map(Number)).toEqual([20, 6, 120]);
    }));
});

describe("a category sheet", () => {
  it("brings back a category that was switched off instead of adding a second one", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale", { code: "A1" });
      const category = await s.insert("stock_categories", { company_id: w.companyId, name: "Shoes", active: false });
      const res = await w.agent.post("/api/stock-items/import-grade-category-template").attach(
        "file",
        await sheet([
          ["Item Code", "Current Category"],
          ["A1", "shoes"],
        ]),
        "items.xlsx"
      );
      expect(res.status, res.text).toBe(200);
      const rows = await w.q("SELECT id, active FROM stock_categories WHERE company_id = $1", [w.companyId]);
      expect(rows).toEqual([{ id: category, active: true }]);
      expect(await w.q("SELECT category_id FROM stock_items WHERE id = $1", [item])).toEqual([
        { category_id: category },
      ]);
    }));
});
