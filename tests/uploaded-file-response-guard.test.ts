import express from "express";
import multer from "multer";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { securityHeadersMiddleware } from "../server/security/securityHeaders";
import {
  UPLOADED_FILE_DOWNLOAD_PATHS,
  isActiveContentUpload,
  rejectActiveContentUploads,
  storedUploadExtension,
  uploadedFileResponseGuard,
} from "../server/security/uploadedFileResponse";

const HTML_PAYLOAD = Buffer.from("<script>fetch('/api/csrf-token')</script>");

function appServing(contentType: string, disposition?: string) {
  const app = express();
  app.use(securityHeadersMiddleware("production"));
  app.use(UPLOADED_FILE_DOWNLOAD_PATHS, uploadedFileResponseGuard);
  const handler: express.RequestHandler = (_req, res) => {
    res.setHeader("Content-Type", contentType);
    if (disposition) res.setHeader("Content-Disposition", disposition);
    res.send(HTML_PAYLOAD);
  };
  app.get("/api/factory/uploads/:folder/:filename", handler);
  app.get("/api/factory/uploads/workers/docs/:filename", handler);
  app.get("/api/tickets/:id/attachments/:attachmentId", handler);
  app.get("/api/factory/shipping-container-docs/:filename", handler);
  app.get("/api/factory/shipping-invoice-docs/:filename", handler);
  app.get("/api/factory/uploads-missing", (_req, res) => res.status(404).json({ message: "File not found" }));
  app.get("/api/reports/html", (_req, res) => res.type("html").send("<p>report</p>"));
  return app;
}

describe("uploaded file response guard", () => {
  it.each([
    ["text/html; charset=utf-8", "/api/factory/uploads/chat/x.html"],
    ["application/javascript", "/api/factory/uploads/chat/x.js"],
    ["image/svg+xml", "/api/tickets/1/attachments/2"],
    ["text/xml", "/api/factory/uploads/workers/docs/x.xml"],
    ["application/octet-stream", "/api/factory/uploads/chat/x.bin"],
    ["application/javascript", "/api/factory/shipping-container-docs/1-a.js"],
    ["text/html; charset=utf-8", "/api/factory/shipping-invoice-docs/1-a.html"],
  ])("forces %s uploads to a sandboxed download", async (contentType, url) => {
    const response = await request(appServing(contentType, 'inline; filename="x"')).get(url).expect(200);

    expect(response.headers["content-type"]).toBe("application/octet-stream");
    expect(response.headers["content-disposition"]).toBe('attachment; filename="x"');
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-security-policy"]).toMatch(/^sandbox; default-src 'none'/);
  });

  it("adds an attachment disposition when the route set none", async () => {
    const response = await request(appServing("text/html")).get("/api/factory/uploads/chat/x.html").expect(200);
    expect(response.headers["content-disposition"]).toBe("attachment");
  });

  it("keeps raster images inline, inside a sandbox", async () => {
    const response = await request(appServing("image/png", "inline")).get("/api/factory/uploads/chat/x.png");

    expect(response.headers["content-type"]).toBe("image/png");
    expect(response.headers["content-disposition"]).toBe("inline");
    expect(response.headers["content-security-policy"]).toMatch(/^sandbox;/);
  });

  it("keeps PDFs inline without the sandbox that browsers refuse to render them under", async () => {
    const response = await request(appServing("application/pdf", "inline")).get("/api/factory/uploads/chat/x.pdf");

    expect(response.headers["content-type"]).toBe("application/pdf");
    expect(response.headers["content-disposition"]).toBe("inline");
    expect(response.headers["content-security-policy"]).not.toMatch(/sandbox/);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("leaves JSON error responses alone", async () => {
    const response = await request(appServing("text/html")).get("/api/factory/uploads-missing").expect(404);

    expect(response.headers["content-type"]).toMatch(/^application\/json/);
    expect(response.headers["content-disposition"]).toBeUndefined();
  });

  it("does not touch server-generated pages outside the upload paths", async () => {
    const response = await request(appServing("text/html")).get("/api/reports/html").expect(200);

    expect(response.headers["content-type"]).toMatch(/^text\/html/);
    expect(response.headers["content-disposition"]).toBeUndefined();
  });
});

describe("upload acceptance", () => {
  it.each([
    ["page.html", "text/html"],
    ["page.HTM", "application/octet-stream"],
    ["logo.svg", "image/svg+xml"],
    ["run.js", "text/javascript"],
    ["innocent.png", "text/html"],
    ["feed.xml", "application/xml"],
  ])("refuses %s (%s)", (name, mime) => {
    expect(isActiveContentUpload(name, mime)).toBe(true);
  });

  it.each([
    ["invoice.pdf", "application/pdf"],
    ["photo.JPG", "image/jpeg"],
    ["sheet.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["notes.txt", "text/plain"],
  ])("accepts %s (%s)", (name, mime) => {
    expect(isActiveContentUpload(name, mime)).toBe(false);
  });

  it("keeps only short, inert, lower-cased extensions on stored files", () => {
    expect(storedUploadExtension("Scan.PDF")).toBe(".pdf");
    expect(storedUploadExtension("evil.html")).toBe("");
    expect(storedUploadExtension("weird.p h p")).toBe("");
    expect(storedUploadExtension("noextension")).toBe("");
    expect(storedUploadExtension("long.abcdefghijk")).toBe("");
  });

  it("rejects an HTML upload through multer with a 415", async () => {
    const app = express();
    const upload = multer({ storage: multer.memoryStorage(), fileFilter: rejectActiveContentUploads });
    app.post("/upload", upload.single("file"), (_req, res) => res.json({ ok: true }));
    app.use(
      (err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
        res.status(err.status ?? 500).json({ message: err.message });
      }
    );

    await request(app).post("/upload").attach("file", HTML_PAYLOAD, "x.html").expect(415);
    await request(app)
      .post("/upload")
      .attach("file", Buffer.from("%PDF-1.4"), { filename: "x.pdf", contentType: "application/pdf" })
      .expect(200);
  });
});

describe("shipping container document uploads", () => {
  async function upload(name: string, contentType: string) {
    const { scrUpload } = await import("../server/routes/factory/shipping-containers/_helpers");
    const app = express();
    app.post("/upload", scrUpload, (_req, res) => res.json({ ok: true }));
    return request(app).post("/upload").attach("file", HTML_PAYLOAD, { filename: name, contentType });
  }

  it.each([
    ["b.html", "application/pdf"],
    ["a.js", "application/pdf"],
    ["c.svg", "image/png"],
  ])("refuses %s even when declared as %s", async (name, contentType) => {
    const response = await upload(name, contentType);
    expect(response.status).toBe(400);
    expect(response.body.ok).toBeUndefined();
  });

  it("still accepts a PDF", async () => {
    const response = await upload("invoice.pdf", "application/pdf");
    expect(response.status).toBe(200);
  });
});
