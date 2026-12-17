import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pool } from "../server/db";
import { sendOrderPhoneCode } from "../server/services/retail/onlineOrderOtpDelivery";
import { otpConfiguration } from "../server/services/retail/onlineOrderOtpConfiguration";

// The real settings store reads the main WhatsApp instance (whatsapp_settings
// id 1) from PostgreSQL. The suite sets it for the test and puts back what was
// there; backend files run one at a time, so no other suite sees the change.
type MainInstance = { instance_id: string; api_token: string; enabled: boolean };
let previous: MainInstance | undefined;

beforeAll(async () => {
  const saved = await pool.query<MainInstance>(
    `SELECT instance_id, api_token, enabled FROM whatsapp_settings WHERE id = 1`
  );
  previous = saved.rows[0];
  await pool.query(
    `INSERT INTO whatsapp_settings (id, instance_id, api_token, enabled) VALUES (1, '1234567890', 'synthetic', true)
     ON CONFLICT (id) DO UPDATE SET instance_id = EXCLUDED.instance_id, api_token = EXCLUDED.api_token, enabled = true`
  );
});

afterAll(async () => {
  if (previous) {
    await pool.query(`UPDATE whatsapp_settings SET instance_id = $1, api_token = $2, enabled = $3 WHERE id = 1`, [
      previous.instance_id,
      previous.api_token,
      previous.enabled,
    ]);
  } else {
    await pool.query(`DELETE FROM whatsapp_settings WHERE id = 1`);
  }
});

afterEach(() => vi.unstubAllGlobals());
describe("retail OTP transport", () => {
  it("sends only to the requested international phone through the expected main instance", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ idMessage: "synthetic-id" })));
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendOrderPhoneCode("+96170123456", "123456", "1234567890")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("1234567890");
    const payload = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(payload.chatId).toBe("96170123456@c.us");
    expect(payload.message).toContain("123456");
    expect(payload.message).toContain("Do not share");
    expect(await sendOrderPhoneCode("+96170123456", "123456", "9999999999")).toBe(false);
    expect(await sendOrderPhoneCode("96170123456@g.us", "123456", "1234567890")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("rejects absent, malformed and undersized configuration", () => {
    expect(otpConfiguration({})).toBeNull();
    expect(
      otpConfiguration({
        RETAIL_ONLINE_OTP_ENABLED: "true",
        RETAIL_ONLINE_OTP_SECRET: "short",
        RETAIL_ONLINE_OTP_INSTANCE_ID: "1234567890",
      })
    ).toBeNull();
    expect(
      otpConfiguration({
        RETAIL_ONLINE_OTP_ENABLED: "true",
        RETAIL_ONLINE_OTP_SECRET: "x".repeat(32),
        RETAIL_ONLINE_OTP_INSTANCE_ID: "invalid",
      })
    ).toBeNull();
  });
});
