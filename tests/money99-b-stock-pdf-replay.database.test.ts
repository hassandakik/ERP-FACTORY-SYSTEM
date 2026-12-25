/**
 * The stock report a shop sends to its WhatsApp group, and what
 * a historical cost replay or repair refuses before it starts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as delivery from "../server/routes/whatsapp-fast-send/whatsappFastSendRoutesSendBufferFast";
import { decimal } from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalRateWithinEvidencedRange";
import { failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

afterEach(() => vi.restoreAllMocks());

describe("sending a shop's stock report to its WhatsApp group", () => {
  it("sends one PDF to the shop's own group and reports what the provider answered", () =>
    withFactoryWorld(async (w) => {
      const send = vi.spyOn(delivery, "sendBufferFast").mockResolvedValue({ success: true, mode: "upload" });
      const post = () => w.agent.post("/api/pos/send-stock-pdf").send({ locationId: w.locationId });
      const rows = await stockRows(w);
      await rows.hold(w.locationId, await rows.item("Sacks"), "5", "2", "10");

      const noGroup = await post();
      expect(noGroup.status).toBe(400);
      expect(noGroup.body.message).toBe("No WhatsApp group configured for this location");
      expect(send).not.toHaveBeenCalled();

      await w.q("UPDATE locations SET whatsapp_group_chat_id='120363000000000999@g.us' WHERE id=$1", [w.locationId]);
      const sent = await post();
      expect(sent.status, sent.text).toBe(200);
      expect(sent.body).toEqual({ success: true, deliveryMode: "upload", deliveryStatus: "accepted" });
      expect(send).toHaveBeenCalledTimes(1);
      const [, group, pdf] = send.mock.calls[0];
      expect(group).toBe("120363000000000999@g.us");
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

      send.mockResolvedValue({ success: false, mode: "upload", error: "quota exceeded" });
      const refused = await post();
      expect(refused.status).toBe(502);
      expect(refused.body.message).toBe("quota exceeded");
    }));

  it("sends nothing for an unknown location or when the stock cannot be read", () =>
    withFactoryWorld(async (w) => {
      const send = vi.spyOn(delivery, "sendBufferFast").mockResolvedValue({ success: true, mode: "upload" });
      const post = (locationId?: number) => w.agent.post("/api/pos/send-stock-pdf").send({ locationId });
      const none = await post();
      expect(none.status).toBe(400);
      const unknown = await post(2_000_000_000);
      expect(unknown.status).toBe(404);
      const recover = failStatements(w, /whatsapp_group_chat_id/);
      const failed = await post(w.locationId);
      recover();
      expect(failed.status).toBe(500);
      expect(send).not.toHaveBeenCalled();
    }));
});

describe("preparing a replay of historical raw material costs", () => {
  it("finds no supplier to prepare in a company that never bought raw material", () =>
    withFactoryWorld(async (w) => {
      const reply = await w.agent
        .post("/api/factory/raw-stock/recalc/historical-replay/apply")
        .send({ supplierIds: [1] });
      expect(reply.status).toBe(409);
      expect(reply.body.code).toBe("HISTORICAL_REPLAY_NO_SUPPLIERS");
    }));
});

describe("a figure in the historical sales cost repair", () => {
  it("must be a finite number, and an empty one counts as zero", () => {
    expect(decimal(null, "rate").toNumber()).toBe(0);
    for (const bad of ["abc", Number.NaN, Infinity])
      expect(() => decimal(bad, "rate")).toThrow("HSCR_NON_FINITE_DECIMAL:rate");
  });
});
