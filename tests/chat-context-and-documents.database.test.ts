/** What the assistant knows before it answers, and the documents it reads or prepares. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { getERPContext } from "../server/chat/erpContext";
import { extractPOFromText } from "../server/chat/poTextExtraction";
import { buildVerifyContainerDraft } from "../server/chat/verifyContainerDraft";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld } from "./helpers/reportCaseWorld";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the assistant's view of a company", () => {
  it("knows the stock that does not move, the goods on the way and what is unpaid", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const own = { company_id: w.companyId };
      const supplier = await insert("suppliers", {
        ...own,
        code: w.tag,
        legal_name: "Euro Textiles",
        email: `${w.tag}@example.test`,
      });
      const customer = await insert("customers", { ...own, code: w.tag, legal_name: "Big Buyer" });
      const item = async (code: string, value: number) => {
        const id = await insert("stock_items", { ...own, code, name: `${code} rags`, uom: "KG" });
        await insert("inventory", {
          ...own,
          location_id: w.locationId,
          stock_item_id: id,
          quantity: 7,
          total_value: value,
        });
        return id;
      };
      await item("SLOW", 900);
      await item("MID", 300);
      await item("CHEAP", 20);
      const sold = await item("SOLD", 400);
      await insert("sales_items", {
        voucher_id: await w.voucher("Sales", new Date().toISOString().slice(0, 10)),
        stock_item_id: sold,
        quantity: 2,
        cost_price: 1,
        selling_price: 1,
        total_sales: 100,
        total_cost: 60,
        profit: 40,
      });
      const container = await insert("containers", {
        ...own,
        supplier_id: supplier,
        container_number: "MSCU1234567",
        import_date: "2026-01-01",
      });
      const order = (number: string, status: string, age: number) =>
        w.q(
          `INSERT INTO purchase_orders(company_id,container_id,supplier_id,po_number,status,items_total,freight,created_at)
           VALUES($1,$2,$3,$4,$5,100,10,now()-make_interval(days=>$6))`,
          [w.companyId, container, supplier, `${w.tag}${number}`, status, age]
        );
      await order("OLD", "OTW", 100);
      await order("NEW", "OTW", 10);
      await order("OPEN", "Open", 1);
      const sale = {
        ...own,
        container_id: container,
        customer_id: customer,
        sale_date: "2026-04-01",
        total_amount: 9,
        commission: 0,
        container_cost: 5,
      };
      await insert("container_sales", { ...sale, payment_status: "PARTIAL" });

      const context = await getERPContext(w.companyId);
      expect(context.financialSummary).toMatchObject({ openPurchaseOrders: 1, pendingContainerSales: 1 });
      expect(context.slowMovingStock.map((row) => [row.itemCode, row.value, row.recommendation]).sort()).toEqual([
        ["CHEAP", 20, "Monitor"],
        ["MID", 300, "Monitor"],
        ["SLOW", 900, "Consider markdown/promotion"],
      ]);
      expect(context.itemsToMarkdown.map((row) => row.itemCode)).toEqual(["SLOW", "MID"]);
      expect(context.overdueContainers).toEqual([
        { poNumber: `${w.tag}OLD`, supplierName: "Euro Textiles", amount: 110, daysInTransit: 100, status: "OVERDUE" },
      ]);
      const travelling = context.containersInTransit.map((row) => [row.poNumber, row.daysInTransit, row.isOverdue]);
      expect(travelling.sort()).toEqual([
        [`${w.tag}NEW`, 10, false],
        [`${w.tag}OLD`, 100, true],
      ]);
      expect(context.topSellingItems).toMatchObject([
        { itemCode: "SOLD", totalProfit: "40.00", profitMargin: "40.0%" },
      ]);
    }));

  it("prepares a verification sheet for a container of the company only", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const own = { company_id: w.companyId };
      const supplier = await insert("suppliers", {
        ...own,
        code: w.tag,
        legal_name: "Euro",
        email: `${w.tag}@example.test`,
      });
      const container = await insert("containers", {
        ...own,
        supplier_id: supplier,
        container_number: "MSCU1234567",
        import_date: "2026-01-01",
      });
      const proforma = await insert("supplier_proformas", { ...own, supplier_id: supplier, reference: "PF-1" });
      const draft = {
        containerNumber: "MSCU1234567",
        containerId: container,
        supplierId: supplier,
        supplierName: "Euro",
        proformas: [{ id: proforma, reference: "PF-1" }],
      };
      expect(await buildVerifyContainerDraft("please verify container mscu1234567", w.companyId)).toEqual(draft);
      expect(await buildVerifyContainerDraft("verification excel MSCU1234567", w.companyId)).toEqual(draft);
      expect(await buildVerifyContainerDraft("verify container MSCU1234567", await w.otherCompany())).toBeUndefined();
      expect(await buildVerifyContainerDraft("verify it", w.companyId)).toBeUndefined();
      expect(await buildVerifyContainerDraft("where is MSCU1234567", w.companyId)).toBeUndefined();
    }));
});

describe("reading a purchase order with the AI provider", () => {
  const withProvider = (work: (reply: (content: string) => void, sent: string[]) => Promise<void>) =>
    withReportWorld(async () => {
      let content = "";
      const sent: string[] = [];
      vi.stubEnv("GEMINI_API_KEY", "");
      vi.stubEnv("XAI_API_KEY", "");
      vi.stubEnv("OPENAI_API_KEY", "test-only");
      vi.stubGlobal("fetch", async (_url: unknown, init?: RequestInit) => {
        sent.push(String(init?.body));
        return Response.json({ choices: [{ message: { content } }] });
      });
      await work((next) => {
        content = next;
      }, sent);
    });

  it("returns the order found in the text and nothing for an unusable answer", () =>
    withProvider(async (reply, sent) => {
      reply('```json\n{"poNumber":"PO-9","items":[{"name":"Rags","code":"R","quantity":2,"rate":3}]}\n```');
      expect(await extractPOFromText("PO-9 Rags 2 x 3")).toEqual({
        poNumber: "PO-9",
        items: [{ name: "Rags", code: "R", quantity: 2, rate: 3 }],
      });
      expect(sent[0]).toContain("PO-9 Rags 2 x 3");
      reply('{"poNumber":"PO-9"}');
      expect(await extractPOFromText("no lines")).toBeNull();
      reply("Sorry, I cannot read that");
      expect(await extractPOFromText("noise")).toBeNull();
      vi.stubEnv("OPENAI_API_KEY", "");
      expect(await extractPOFromText("no provider")).toBeNull();
      expect(sent).toHaveLength(3);
    }));
});
