/**
 * A POS stock-transfer revision image goes to the Settings → Stock Transfers
 * WhatsApp group of the POS source location, falling back to the company's
 * transfer group, and is skipped when neither is set. Neither the source's POS
 * chat nor the destination's group may receive it. The route passing the POS
 * source is covered by tests/stock-transfer-revision-lifecycle-routes-coverage.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const whatsapp = vi.hoisted(() => ({
  sendWhatsAppFileToChatIdPos: vi.fn(async (_chatId: string, ..._rest: unknown[]) => ({ success: true })),
  sendWhatsAppTextToChatIdPos: vi.fn(async (_chatId: string, ..._rest: unknown[]) => ({ success: true })),
}));
vi.mock("../server/services/whatsappService", () => whatsapp);
vi.mock("../server/helpers/generateTransferImage", () => ({
  generateRevisedTransferImageBuffer: vi.fn(async () => Buffer.from("png")),
}));

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { sendRevisedTransferWhatsApp } from "../server/helpers/sendRevisedTransferWhatsApp";

async function locationsFor(world: FactoryWorld, sourceTransferGroup: string | null) {
  const source = await world.one(
    `INSERT INTO locations (company_id, code, name, transfer_wa_group_chat_id, whatsapp_group_chat_id)
     VALUES ($1, $2, 'POS Source', $3, 'pos-chat@g.us') RETURNING id`,
    [world.companyId, `S${world.tag}`.slice(0, 20), sourceTransferGroup]
  );
  const destination = await world.one(
    `INSERT INTO locations (company_id, code, name, transfer_wa_group_chat_id)
     VALUES ($1, $2, 'Destination', 'destination@g.us') RETURNING id`,
    [world.companyId, `D${world.tag}`.slice(0, 20)]
  );
  return { source, destination };
}

function send(source: number, destination: number) {
  return sendRevisedTransferWhatsApp({
    sourceLocationId: source,
    sourceLocationName: "POS Source",
    destinationLocationId: destination,
    destLocationName: "Destination",
    items: [{ stockItemId: 1, stockItemName: "Bale", originalQuantity: 10, delta: 2, newQuantity: 12 }],
    voucherNumber: "ST-1",
    voucherDate: "2026-01-01",
  });
}

const recipients = () => [
  ...whatsapp.sendWhatsAppFileToChatIdPos.mock.calls.map((call) => call[0]),
  ...whatsapp.sendWhatsAppTextToChatIdPos.mock.calls.map((call) => call[0]),
];

describe("revised stock transfer WhatsApp recipient", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends to the POS source location's transfer group", async () => {
    await withFactoryWorld(async (world) => {
      await world.q(`UPDATE companies SET transfer_wa_group_chat_id = 'company@g.us' WHERE id = $1`, [world.companyId]);
      const { source, destination } = await locationsFor(world, "source-transfers@g.us");
      await send(source, destination);
      expect(new Set(recipients())).toEqual(new Set(["source-transfers@g.us"]));
    });
  });

  it("falls back to the company transfer group, never the POS chat or the destination", async () => {
    await withFactoryWorld(async (world) => {
      await world.q(`UPDATE companies SET transfer_wa_group_chat_id = 'company@g.us' WHERE id = $1`, [world.companyId]);
      const { source, destination } = await locationsFor(world, null);
      await send(source, destination);
      expect(new Set(recipients())).toEqual(new Set(["company@g.us"]));
    });
  });

  it("skips the message when no transfer group is configured", async () => {
    await withFactoryWorld(async (world) => {
      await world.q(`UPDATE companies SET transfer_wa_group_chat_id = NULL WHERE id = $1`, [world.companyId]);
      const { source, destination } = await locationsFor(world, null);
      await send(source, destination);
      expect(recipients()).toEqual([]);
    });
  });
});
