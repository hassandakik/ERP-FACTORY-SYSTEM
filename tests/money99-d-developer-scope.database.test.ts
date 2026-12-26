/** A developer may look at other companies, but writes only into the selected one. */
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registerRefStockTransferRoutes } from "../server/routes/factory/stock/refStockTransferRoutes";
import { rowInserter } from "./helpers/insertRow";
import { whileFailing } from "./helpers/money99aRoute";
import { ledgerOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { repliesAlone, strangerCompany } from "./helpers/money99dAlone";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies } from "./helpers/routeReplies";

const DAY = "2026-05-04";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a developer", () => {
  it("cannot write accounts, vouchers or corrections into a company that is not selected", () =>
    withFactoryWorld(
      async (w) => {
        const companyId = await strangerCompany(w);
        const agent = await w.agentFor("Developer");
        const till = await ledgerOf(w, "TILL", "Cash");
        const account = { companyId, code: "X", name: "X", accountType: "Cash" };
        const voucher = { companyId, voucherType: "Journal", voucherDate: DAY, totalAmount: "5" };
        const preview = { companyId, rows: [{ date: DAY, location: "A", name: "B", produced: 1 }] };
        const answers = [
          await agent.post("/api/ledger-accounts").send(account),
          await agent.post("/api/vouchers").send(voucher),
          await agent.post("/api/stock-adjustments/bulk-correction/preview").send(preview),
        ];
        for (const res of answers) expect(res.status, res.text).toBeGreaterThanOrEqual(400);
        expect(
          await w.q("SELECT id FROM ledger_accounts WHERE company_id = ANY($1)", [[companyId, w.companyId]])
        ).toEqual([{ id: till }]);
        expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [companyId])).toEqual([]);
      },
      { companyType: "erp" }
    ));
});

describe("a container document", () => {
  it("is kept in the database when the disk refuses it, and not reported as saved when the database does", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const container = await (await stockRows(w)).container();
      const type = await insert("container_document_types", {
        company_id: w.companyId,
        code: `${w.tag}B`,
        label: "Bill",
      });
      // No disk takes a file name this long, so only the database copy can be kept.
      const filename = `bill.${"x".repeat(300)}`;
      const upload = () =>
        w.agent
          .post(`/api/factory/containers/${container}/documents`)
          .field("docTypeId", String(type))
          .attach("file", Buffer.from("%PDF-1.4"), { filename, contentType: "application/pdf" });
      const kept = await upload();
      expect(kept.status, kept.text).toBe(200);
      const lost = await whileFailing(w, /insert into "container_documents"/, upload);
      expect(lost.status).toBe(500);
      const stored = await w.q("SELECT file_name, file_data FROM container_documents WHERE container_id = $1", [
        container,
      ]);
      expect(stored).toEqual([{ file_name: filename, file_data: Buffer.from("%PDF-1.4").toString("base64") }]);
    }));
});

describe("work that must stay online or on record", () => {
  it("a cancelled container that does not exist cannot be restored", () =>
    withFactoryWorld((w) =>
      expectReplies(w, [["post", "/api/factory/v5/containers/2147480001/restore", {}, 404, "Container not found"]])
    ));

  it("a REF transfer is refused on a factory PC without internet", () =>
    withFactoryWorld(async (w) => {
      vi.stubEnv("OFFLINE_PC_LOCAL_MODE", "entry");
      const reversal = {
        expectedCompanyId: w.companyId,
        voucherNumber: `ST-${randomUUID()}`,
      };
      await repliesAlone(w, registerRefStockTransferRoutes, [
        [
          "post /api/factory/ref-stock-transfers/reverse",
          reversal,
          409,
          "REF transfers must be posted in the online factory system.",
        ],
      ]);
    }));
});
