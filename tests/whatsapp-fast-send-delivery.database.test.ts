/** Sending a PDF from the POS to WhatsApp: direct upload, link fallback, second instance, and what the cashier is told. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ACCEPTED, connectWhatsApp, withFakeGreenApi } from "./helpers/fakeGreenApi";

const GROUP = "120363000000000999@g.us";
const PDF = Buffer.from("%PDF-1.4 till report");
const REJECTED = { body: "failed to upload file" };

const send = (w: FactoryWorld, body: object = {}) =>
  w.agent
    .post("/api/pos/send-whatsapp-pdf-upload")
    .send({ pdfBase64: PDF.toString("base64"), locationId: w.locationId, filename: "Till/1.pdf", ...body });
const group = (w: FactoryWorld) =>
  w.q(`UPDATE locations SET whatsapp_group_chat_id = $2 WHERE id = $1`, [w.locationId, GROUP]);

afterEach(() => vi.unstubAllEnvs());

describe("sending an uploaded PDF to the location's group", () => {
  it("explains what is missing before anything is sent", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        const refused = async (body: object, status: number, message: string) => {
          const res = await send(w, body);
          expect([res.status, res.body.message]).toEqual([status, message]);
        };
        await refused({ pdfBase64: "" }, 400, "pdfBase64 is required");
        await refused({ locationId: 0 }, 400, "locationId is required");
        await refused({ locationId: 2_147_481_900 }, 404, "Location not found");
        await refused({}, 400, "No WhatsApp group configured for this location");
        await group(w);
        await w.q(`DELETE FROM whatsapp_settings`);
        await refused({}, 502, "WhatsApp credentials not configured");
        await connectWhatsApp(w, 2, false);
        await refused({}, 502, "WhatsApp sending is disabled");
        expect(api.calls).toEqual([]);
      })
    ));

  it("uploads the file bytes under a safe name, through the main instance when the POS has none", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        await group(w);
        await w.q(`DELETE FROM whatsapp_settings`);
        await connectWhatsApp(w, 1, false);
        const res = await send(w, { caption: "Shift 4" });
        expect(res.body).toEqual({ success: true, deliveryMode: "upload", deliveryStatus: "accepted" });
        expect(api.calls).toHaveLength(1);
        expect(api.calls[0]).toMatchObject({ instance: "110001", method: "sendFileByUpload" });
        for (const part of [GROUP, "Shift 4", 'filename="Till_1.pdf"', PDF.toString()])
          expect(api.calls[0].body).toContain(part);
      })
    ));

  it("does not try again when the provider may already have the file", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        await group(w);
        await connectWhatsApp(w, 2);
        for (const reply of [{ status: 503, body: "busy" }, { body: "{}" }]) {
          api.reply("sendFileByUpload", reply);
          const res = await send(w);
          expect(res.status).toBe(502);
          expect(res.body.message).toContain("outcome is unknown");
        }
        expect(api.methods()).toEqual(["sendFileByUpload", "sendFileByUpload"]);
      })
    ));

  it("reports the rejection when the server has no public address to serve the file from", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        vi.stubEnv("WHATSAPP_PUBLIC_BASE_URL", "");
        vi.stubEnv("RENDER_EXTERNAL_URL", "");
        await group(w);
        await connectWhatsApp(w, 2);
        api.reply("sendFileByUpload", REJECTED);
        expect((await send(w)).body.message).toBe("Green API failed to upload file");
        expect(api.methods()).toEqual(["sendFileByUpload"]);

        api.reply("sendFileByUrl", ACCEPTED);
        const res = await send(w).set({ "X-Forwarded-Host": "erp.example.com", "X-Forwarded-Proto": "https, http" });
        expect(res.body.deliveryMode).toBe("url");
        const { urlFile } = JSON.parse(api.calls.at(-1)?.body ?? "{}");
        expect(urlFile).toMatch(/^https:\/\/erp\.example\.com\/api\/whatsapp\/fast-file\/[0-9a-f]{64}$/);
      })
    ));

  it("offers the file by link after a rejected upload, and the link serves exactly that file", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        vi.stubEnv("WHATSAPP_PUBLIC_BASE_URL", "https://erp.example.com/ ");
        await group(w);
        await connectWhatsApp(w, 2);
        api.reply("sendFileByUpload", REJECTED);
        expect((await send(w)).body).toMatchObject({ success: true, deliveryMode: "url" });
        const queued = JSON.parse(api.calls.at(-1)?.body ?? "{}");
        expect(queued).toMatchObject({ chatId: GROUP, fileName: "Till_1.pdf", caption: "Till_1.pdf" });
        const path = new URL(queued.urlFile).pathname;
        const file = await w.agent.get(path).buffer(true);
        expect(file.status).toBe(200);
        expect(Buffer.from(file.body).equals(PDF)).toBe(true);
        expect(file.headers["content-disposition"]).toBe(
          "inline; filename=\"Till_1.pdf\"; filename*=UTF-8''Till_1.pdf"
        );
        expect((await w.agent.head(path)).headers["content-length"]).toBe(String(PDF.length));
        expect((await w.agent.get("/api/whatsapp/fast-file/unknown")).status).toBe(404);
      })
    ));

  it("says what the link attempt answered, and withdraws a link the provider refused", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        vi.stubEnv("WHATSAPP_PUBLIC_BASE_URL", "https://erp.example.com");
        await group(w);
        await connectWhatsApp(w, 2);
        api.reply("sendFileByUpload", REJECTED);
        const answer = async (status: number, body: unknown) => {
          api.reply("sendFileByUrl", { status, body });
          const res = await send(w);
          expect(res.status).toBe(502);
          return String(res.body.message);
        };
        expect(await answer(400, "bad link")).toBe("Green API failed to upload file");
        const withdrawn = JSON.parse(api.calls.at(-1)?.body ?? "{}").urlFile;
        expect((await w.agent.get(new URL(withdrawn).pathname)).status).toBe(404);
        expect(await answer(500, "oops")).toContain("URL send outcome is unknown");
        expect(await answer(200, { queued: true })).toContain("did not return a message ID");
        expect(await answer(200, "not json")).toContain("did not return a message ID");
      })
    ));

  it("tries the other instance when the first has used up its quota", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        vi.stubEnv("WHATSAPP_PUBLIC_BASE_URL", "https://erp.example.com");
        await w.q(`DELETE FROM whatsapp_settings`);
        await group(w);
        await connectWhatsApp(w, 2);
        api.reply("sendFileByUpload", REJECTED);
        const quota = { status: 466, body: "CORRESPONDENTS_QUOTE_EXCEEDED" };
        api.reply("sendFileByUrl", quota);
        expect((await send(w)).body.message).toContain("monthly chat limit");
        api.reply("sendFileByUrl", { status: 466, body: "QUOTE_EXCEEDED" });
        expect((await send(w)).body.message).toContain("monthly quota has been reached");

        await connectWhatsApp(w, 1);
        api.reply("sendFileByUrl", quota, ACCEPTED);
        expect((await send(w)).body).toMatchObject({ success: true, deliveryMode: "url" });
        expect(api.calls.slice(-2).map((call) => call.instance)).toEqual(["110002", "110001"]);
        api.reply("sendFileByUrl", quota, { status: 500, body: "?" });
        expect((await send(w)).body.message).toContain("URL send outcome is unknown");
        api.reply("sendFileByUrl", quota, { status: 400, body: "no" });
        expect((await send(w)).body.message).toContain("monthly chat limit");
      })
    ));
});
