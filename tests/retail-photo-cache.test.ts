import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import request from "supertest";
import { rolledBackApp, withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { otherCompany } from "./helpers/voucherReadFixture";
import { retailMediaEtag, retailMediaNotModified, retailMediaThumbnail } from "../server/services/retail/retailMediaResponse";

describe("retail photo HTTP cache", () => {
  it("revalidates only retail media, never serves stale private photos offline, and keeps other API requests network-only", async () => {
    let onFetch: ((event: { request: Request; respondWith: (response: Promise<Response>) => void }) => void) | undefined;
    const fetch = vi.fn(async (_request: Request, _options: RequestInit) => new Response("ok"));
    runInNewContext(readFileSync("client/public/sw.js", "utf8"), {
      self: {
        location: { origin: "https://erp.example" },
        addEventListener: (name: string, handler: typeof onFetch) => { if (name === "fetch") onFetch = handler; },
      },
      URL, Request, Response, fetch,
    });
    const dispatch = (path: string, cache: RequestCache = "default") => {
      let result: Promise<Response> | undefined;
      onFetch!({ request: new Request("https://erp.example" + path, { cache }), respondWith: (value) => { result = value; } });
      return result!;
    };
    await dispatch("/api/retail/media/5?v=2&size=thumb");
    expect(fetch.mock.calls.at(-1)?.[1]).toEqual({ cache: "no-cache" });
    await dispatch("/api/retail/media/5?v=2", "reload");
    expect(fetch.mock.calls.at(-1)?.[1]).toEqual({ cache: "reload" });
    await dispatch("/api/retail/products-page");
    expect(fetch.mock.calls.at(-1)?.[1]).toEqual({ cache: "no-store" });
    await dispatch("/api/retail/media/5/extra");
    expect(fetch.mock.calls.at(-1)?.[1]).toEqual({ cache: "no-store" });
    fetch.mockRejectedValueOnce(new Error("Offline"));
    expect((await dispatch("/api/retail/media/5?v=2")).status).toBe(503);
  });

  it("binds validators to the actual bytes, user, company, file and representation", () => {
    const input = { userId: "u1", companyId: 1, fileId: 2, fileType: "image/png", fileData: "AAAA", thumbnail: false };
    const tag = retailMediaEtag(input);
    expect(retailMediaEtag(input)).toBe(tag);
    for (const change of [{ userId: "u2" }, { companyId: 3 }, { fileId: 4 }, { fileData: "AQID" }, { fileType: "image/jpeg" }, { thumbnail: true }]) {
      expect(retailMediaEtag({ ...input, ...change })).not.toBe(tag);
    }
    expect(retailMediaNotModified(tag, tag)).toBe(true);
    expect(retailMediaNotModified('"unrelated", ' + tag.slice(2), tag)).toBe(true);
    expect(retailMediaNotModified('"unrelated"', tag)).toBe(false);
    expect(retailMediaNotModified(undefined, tag)).toBe(false);
  });

  it("generates a smaller bounded thumbnail, preserving unsupported or small inputs", async () => {
    const canvas = createCanvas(1000, 500);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0088ff";
    ctx.fillRect(0, 0, 1000, 500);
    const original = canvas.toBuffer("image/png");
    const result = await retailMediaThumbnail(original, "image/png");
    expect(result.cacheable).toBe(true);
    expect(result.type).toBe("image/webp");
    expect(result.bytes.length).toBeLessThan(original.length);
    const image = await loadImage(result.bytes);
    expect([image.width, image.height]).toEqual([320, 160]);
    const small = createCanvas(32, 32).toBuffer("image/png");
    expect((await retailMediaThumbnail(small, "image/png")).bytes).toEqual(small);
    expect((await retailMediaThumbnail(original, "image/svg+xml")).bytes).toEqual(original);
    const oversized = Buffer.from(original);
    oversized.writeUInt32BE(100_000, 16);
    expect((await retailMediaThumbnail(oversized, "image/png")).bytes).toEqual(oversized);
  });

  it("only returns 304 for an authorized, unchanged photo and clears browser cache on logout", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type = 'retail' WHERE id = $1", [w.companyId]);
      const canvas = createCanvas(16, 16);
      const data = canvas.toBuffer("image/png");
      const insert = (companyId: number, type = "image/png") => w.one(
        "INSERT INTO stored_files (company_id, file_name, file_type, file_size, file_data) VALUES ($1, 'photo.png', $2, $3, $4) RETURNING id",
        [companyId, type, data.length, data.toString("base64")]
      );
      const file = await insert(w.companyId);
      const foreign = await insert(await otherCompany(w));
      const pdf = await insert(w.companyId, "application/pdf");
      const url = "/api/retail/media/" + file + "?v=2";
      const first = await w.agent.get(url);
      expect(first.status, first.text).toBe(200);
      expect(first.headers["cache-control"]).toBe("private, no-cache, must-revalidate");
      expect(first.headers.vary.toLowerCase()).toContain("cookie");
      expect(first.headers.etag).toMatch(/^W\/"retail-/);
      expect(first.body).toEqual(data);
      const repeated = await w.agent.get(url).set("If-None-Match", first.headers.etag);
      expect(repeated.status).toBe(304);
      expect(repeated.text ?? "").toBe("");
      const thumb = await w.agent.get(url + "&size=thumb").set("If-None-Match", first.headers.etag);
      expect(thumb.status).toBe(200);
      expect(thumb.headers.etag).not.toBe(first.headers.etag);
      const another = await w.agentFor("Admin");
      const otherUser = await another.get(url).set("If-None-Match", first.headers.etag);
      expect(otherUser.status).toBe(200);
      expect(otherUser.headers.etag).not.toBe(first.headers.etag);
      for (const id of [foreign, pdf]) {
        expect((await w.agent.get("/api/retail/media/" + id).set("If-None-Match", "*")).status).toBe(404);
      }
      canvas.getContext("2d").fillRect(0, 0, 16, 16);
      const changed = canvas.toBuffer("image/png");
      await w.q("UPDATE stored_files SET file_data = $1, file_size = $2 WHERE id = $3", [changed.toString("base64"), changed.length, file]);
      const updated = await w.agent.get(url).set("If-None-Match", first.headers.etag);
      expect(updated.status).toBe(200);
      expect(updated.headers.etag).not.toBe(first.headers.etag);
      expect(updated.body).toEqual(changed);
      const anonymous = await request(await rolledBackApp()).get(url).set("If-None-Match", updated.headers.etag);
      expect([401, 403]).toContain(anonymous.status);
      const logout = await w.agent.post("/api/auth/logout").send({});
      expect(logout.status).toBe(200);
      expect(logout.headers["clear-site-data"]).toBe('"cache"');
      expect([401, 403]).toContain((await w.agent.get(url).set("If-None-Match", updated.headers.etag)).status);
    }));
});
