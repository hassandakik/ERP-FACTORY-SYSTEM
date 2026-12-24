/**
 * The container document download handler: which folders it serves, the
 * session-derived actor, the stored document lookup, the safe download
 * headers, disk-or-database bytes, and how denials map to 404/403.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import type { SessionData } from "express-session";
import type { Database } from "../server/db";
import { createContainerDocumentDownloadHandler } from "../server/services/security/protectedAssetDownloadAdapter";
import { transactionOver } from "./helpers/fakeClientTransaction";
import type { RequestDouble } from "./helpers/routeCapture";

let docs: Array<Record<string, unknown>>;
let selects: number;

// The handler's select lists these columns in this order; drizzle reads
// selected rows positionally.
const SELECTED_COLUMNS = ["id", "companyId", "uploadedBy", "storageKey", "fileName", "mimeType", "fileData"];

const storedDocuments = () =>
  transactionOver(() => {
    selects += 1;
    return { rows: docs.map((row) => SELECTED_COLUMNS.map((column) => row[column])) };
  });

const doc = (over: Record<string, unknown> = {}) => ({
  id: 1,
  companyId: 10,
  uploadedBy: "owner",
  storageKey: "container-docs/bill.pdf",
  fileName: "Bill of lading.pdf",
  mimeType: "application/pdf",
  fileData: Buffer.from("PDF-BYTES").toString("base64"),
  ...over,
});

interface DownloadResponse {
  setHeader(name: string, value: number | string | readonly string[]): DownloadResponse;
  removeHeader(name: string): void;
  status(code: number): DownloadResponse;
  json(body: unknown): DownloadResponse;
  send(body: unknown): DownloadResponse;
  sendFile(file: string): void;
}

async function call(
  params: Record<string, string | undefined>,
  session: Record<string, unknown>,
  database?: Pick<Database, "select">
) {
  const recorded = {
    headers: {} as Record<string, string>,
    statusCode: 200,
    body: undefined as unknown,
    sentFile: undefined as string | undefined,
  };
  const res: DownloadResponse = {
    removeHeader(name) {
      delete recorded.headers[name];
    },
    setHeader(name, value) {
      recorded.headers[name] = String(value);
      return res;
    },
    status(code) {
      recorded.statusCode = code;
      return res;
    },
    json(value) {
      recorded.body = value;
      return res;
    },
    send(value) {
      recorded.body = value;
      return res;
    },
    sendFile(file) {
      recorded.sentFile = file;
    },
  };
  // A missing route parameter is absent from req.params.
  const routeParams: Record<string, string> = {};
  for (const [name, value] of Object.entries(params)) if (value !== undefined) routeParams[name] = value;
  const req: RequestDouble = { params: routeParams, session: session as Partial<SessionData> };
  const next = vi.fn();
  const handler = createContainerDocumentDownloadHandler(database ?? (await storedDocuments()));
  await handler(req as Request, res as Response, next);
  return { res: recorded, next };
}

const session = (over: Record<string, unknown> = {}) => ({
  userId: "u1",
  currentRole: "Manager",
  currentCompanyId: 10,
  ...over,
});

beforeEach(() => {
  docs = [doc()];
  selects = 0;
  vi.spyOn(fs, "existsSync").mockReturnValue(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("container document download handler", () => {
  it("delegates other upload folders to the next route", async () => {
    for (const folder of ["invoices", undefined]) {
      const { res, next } = await call({ folder, filename: "x.pdf" }, session());
      expect(next).toHaveBeenCalledWith();
      expect(res.body).toBeUndefined();
    }
    expect(selects).toBe(0);
  });

  it("serves stored bytes with safe attachment headers", async () => {
    const { res, next } = await call(
      { folder: "container-docs", filename: "bill.pdf" },
      session({ securityPermissions: ["x", 3] })
    );
    expect(next).not.toHaveBeenCalled();
    expect(res.headers).toEqual({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Bill of lading.pdf"; filename*=UTF-8''Bill%20of%20lading.pdf`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    expect(Buffer.isBuffer(res.body) && (res.body as Buffer).toString()).toBe("PDF-BYTES");
  });

  it("prefers the file on disk and defaults the content type", async () => {
    docs = [doc({ mimeType: null })];
    vi.mocked(fs.existsSync).mockReturnValue(true);
    const { res } = await call({ folder: "container-docs", filename: "bill.pdf" }, session());
    expect(res.sentFile).toBe(path.join(process.cwd(), "uploads", "container-docs/bill.pdf"));
    expect(res.headers["Content-Type"]).toBe("application/octet-stream");
  });

  it("answers 404 when neither disk nor database has the bytes", async () => {
    docs = [doc({ fileData: null })];
    const { res } = await call({ folder: "container-docs", filename: "bill.pdf" }, session());
    expect([res.statusCode, res.body]).toEqual([404, { message: "Not found" }]);
    expect(res.headers).not.toHaveProperty("Content-Type");
    expect(res.headers).not.toHaveProperty("Content-Disposition");
  });

  it("hides missing documents and other companies' documents as 404", async () => {
    docs = [];
    expect((await call({ folder: "container-docs", filename: "bill.pdf" }, session())).res.statusCode).toBe(404);
    docs = [doc({ companyId: 11 })];
    expect((await call({ folder: "container-docs", filename: "bill.pdf" }, session())).res.body).toEqual({
      message: "Not found",
    });
    // A traversal key never reaches the disk: the asset policy rejects it.
    docs = [doc({ storageKey: "container-docs/../secret.pdf" })];
    expect((await call({ folder: "container-docs", filename: "../secret.pdf" }, session())).res.statusCode).toBe(404);
    expect(fs.existsSync).not.toHaveBeenCalled();
  });

  it("refuses sessions without a user, role or matching factory company", async () => {
    for (const s of [
      session({ userId: undefined }),
      session({ currentRole: undefined }),
      session({ currentCompanyId: undefined }),
      session({ factoryCompanyId: 99 }),
    ]) {
      const { res } = await call({ folder: "container-docs", filename: "bill.pdf" }, s);
      expect([res.statusCode, res.body]).toEqual([404, { message: "Not found" }]);
    }
    const sameFactory = await call(
      { folder: "container-docs", filename: "bill.pdf" },
      session({ factoryCompanyId: 10 })
    );
    expect(sameFactory.res.statusCode).toBe(200);
  });

  it("passes unexpected errors on", async () => {
    const failing = await storedDocuments();
    vi.spyOn(failing, "select").mockImplementation(() => {
      throw new Error("db down");
    });
    const { next } = await call({ folder: "container-docs", filename: "bill.pdf" }, session(), failing);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: "db down" }));
  });
});
