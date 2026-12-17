/**
 * The Worker Matrix WhatsApp PDF over HTTP: the requested language reaches the
 * PDF, product names come from the frozen bale snapshot before the current
 * catalog (falling back to the other language, then the article code), and the
 * file name and caption follow the language. WhatsApp and the PDF renderer are
 * stubbed; the bale query runs against PostgreSQL in a rolled-back world.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  pdf: vi.fn(
    async (
      _groups: Array<{ bales: Array<{ productName: string }> }>,
      _date: string,
      _companyName: string,
      _language: string
    ) => Buffer.from("%PDF")
  ),
  send: vi.fn(
    async (_chatId: string, _fileBuffer: Buffer, _fileName: string, _caption: string, _mimeType?: string) => ({
      success: true,
    })
  ),
}));
vi.mock("../server/lib/workerBalesBilingualPdfGenerator", () => ({ generateBilingualWorkerBalesPdf: h.pdf }));
vi.mock("../server/services/whatsappService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/services/whatsappService")>()),
  sendWhatsAppFileByUploadPos: h.send,
}));

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";
import { defined } from "@shared/defined";

const DATE = "2026-11-03";
const SEND = "/api/factory/bales/send-worker-pdf-whatsapp";

afterAll(() => closeTestServer());

describe("Worker Matrix PDF language", () => {
  it("sends Arabic snapshot names first and English names on request", () =>
    withFactoryWorld(async (world) => {
      const worker = await world.one(
        `INSERT INTO factory_workers (company_id, full_name, active) VALUES ($1, 'Ali', TRUE) RETURNING id`,
        [world.companyId]
      );
      const product = (code: string, name: string, nameAr: string | null) =>
        world.one(
          `INSERT INTO factory_bale_products (company_id, code, article_code, name, name_ar)
           VALUES ($1, $2, $2, $3, $4) RETURNING id`,
          [world.companyId, `${world.tag}${code}`, name, nameAr]
        );
      const shirts = await product("A", "Shirts (catalog)", "قمصان (الكتالوج)");
      const jeans = await product("B", "Jeans", null);
      const bale = (ref: string, productId: number, snapshot: string | null, snapshotAr: string | null) =>
        world.q(
          `INSERT INTO factory_bales (company_id, reference_number, weight_kg, status, finalized_by, finalized_at,
             stock_entry_date, product_id, product_name, product_name_ar)
           VALUES ($1, $2, 20, 'IN_STOCK', $3, $4::date + interval '10 hours', $4, $5, $6, $7)`,
          [world.companyId, `${world.tag}${ref}`, worker, DATE, productId, snapshot, snapshotAr]
        );
      await bale("1", shirts, "Shirts (frozen)", "قمصان (مجمدة)");
      await bale("2", jeans, null, null);
      await world.q(
        `INSERT INTO factory_settings (company_id, extra_settings)
         VALUES ($1, '{"productionWorkerMatrixWhatsappGroupId":"group@g.us"}'::jsonb)
         ON CONFLICT (company_id) DO UPDATE SET extra_settings = EXCLUDED.extra_settings`,
        [world.companyId]
      );

      const names = () =>
        defined(h.pdf.mock.calls.at(-1), "h.pdf.mock.calls .at(-1)")[0]
          .flatMap((group) => group.bales.map((entry) => entry.productName))
          .sort();

      const arabic = await world.agent.post(SEND).send({ date: DATE, lang: "ar" });
      expect(arabic.status, arabic.text).toBe(200);
      expect(arabic.body.language).toBe("ar");
      expect(defined(h.pdf.mock.calls.at(-1), "h.pdf.mock.calls.at(-1)")[3]).toBe("ar");
      // Snapshot Arabic first; a bale with no Arabic anywhere falls back to English.
      expect(names()).toEqual(["Jeans", "قمصان (مجمدة)"]);
      const [chatId, , fileName, caption] = defined(h.send.mock.calls.at(-1), "h.send.mock.calls.at(-1)");
      expect(chatId).toBe("group@g.us");
      expect(fileName).toMatch(/ AR\.pdf$/);
      expect(caption).toContain("تقرير بالات العمال");

      const english = await world.agent.post(SEND).send({ date: DATE });
      expect(english.status, english.text).toBe(200);
      expect(names()).toEqual(["Jeans", "Shirts (frozen)"]);
      expect(defined(h.send.mock.calls.at(-1), "h.send.mock.calls.at(-1)")[2]).toMatch(/ EN\.pdf$/);

      const empty = await world.agent.post(SEND).send({ date: "2026-11-04", lang: "ar" });
      expect(empty.status).toBe(404);

      // End Production records the session only: with a WhatsApp group
      // configured it still sends nothing; sending stays the manual action above.
      h.send.mockClear();
      h.pdf.mockClear();
      const ended = await world.agent.post("/api/factory/stock-entry/end-production").send({ date: DATE });
      expect(ended.status, ended.text).toBe(200);
      expect(ended.body).toMatchObject({
        whatsappSent: false,
        message: "Production ended. No WhatsApp message was sent.",
      });
      expect(ended.body.session.productionEndedAt).toBeTruthy();
      expect(h.send).not.toHaveBeenCalled();
      expect(h.pdf).not.toHaveBeenCalled();
      const again = await world.agent.post("/api/factory/stock-entry/end-production").send({ date: DATE });
      expect(again.status).toBe(409);
    }));
});
