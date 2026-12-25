/** Files kept with a shipping container: what may be uploaded, the name offered on download, and pages fetched from this server for a bundle. */
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Request } from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchInternalBuffer,
  safeDownloadName,
  scrUpload,
} from "../server/routes/factory/shipping-containers/_helpers";
import type { RequestDouble } from "./helpers/routeCapture";

afterEach(() => vi.unstubAllEnvs());

describe("a file uploaded to a shipping container", () => {
  const app = express();
  app.post("/upload", scrUpload, (req, res) => {
    res.json({ name: req.file?.originalname, size: req.file?.size });
  });
  const upload = (filename: string, contentType: string) =>
    request(app).post("/upload").attach("file", Buffer.from("page"), { filename, contentType });

  it("is taken when it is a document", async () => {
    const res = await upload("bill.pdf", "application/pdf");
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ name: "bill.pdf", size: 4 });
  });

  it.each([
    ["is a program", "tool.exe", "application/octet-stream"],
    ["is a web page that claims to be a PDF", "bill.html", "application/pdf"],
  ])("is refused when it %s", async (_reason, filename, contentType) => {
    const res = await upload(filename, contentType);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Unsupported file type" });
  });
});

describe("the name offered for a download", () => {
  it.each([
    [null, "download"],
    ["فاتورة", "download"],
    ['bill";\r\n x.pdf', "bill x.pdf"],
    [" Packing list.xlsx ", "Packing list.xlsx"],
  ])("turns %j into %j", (name, safe) => {
    expect(safeDownloadName(name)).toBe(safe);
  });
});

describe("a page fetched from this server for a bundle", () => {
  async function withServer(work: (port: number) => Promise<void>) {
    const server = http.createServer((req, res) => {
      res.statusCode = req.url === "/missing" ? 404 : 200;
      res.end(`${req.url} for ${req.headers.cookie}`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      await work((server.address() as AddressInfo).port);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }
  const signedIn: RequestDouble = { headers: { cookie: "sid=abc" } };

  it("is read as the signed-in user, and a refused page counts as missing", () =>
    withServer(async (port) => {
      vi.stubEnv("PORT", String(port));
      const page = await fetchInternalBuffer(signedIn as Request, "/invoice/5");
      expect(page?.toString()).toBe("/invoice/5 for sid=abc");
      expect(await fetchInternalBuffer(signedIn as Request, "/missing")).toBeNull();
    }));

  it("counts as missing when the server does not answer or the address is not valid", async () => {
    let closedPort = 0;
    await withServer(async (port) => {
      closedPort = port;
    });
    vi.stubEnv("PORT", String(closedPort));
    expect(await fetchInternalBuffer(signedIn as Request, "/invoice/5")).toBeNull();
    expect(await fetchInternalBuffer(signedIn as Request, "/invoice 5")).toBeNull();
  });
});
