import express, { type Express, type Request, type Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registeredRoutes, type RequestDouble } from "./helpers/routeCapture";

/** A request double; `protocol` is settable here and `file` carries only what multer would put in it. */
type FakeRequest = Omit<RequestDouble, "protocol" | "file"> & {
  protocol?: string;
  file?: Partial<Express.Multer.File>;
};

interface ResponseDouble {
  statusCode: number;
  body?: unknown;
  headersSent: boolean;
  status: (statusCode: number) => ResponseDouble;
  json: (body: unknown) => ResponseDouble;
  send: (body?: unknown) => ResponseDouble;
  end: (body?: unknown) => ResponseDouble;
  setHeader: (name: string, value: string | number | readonly string[]) => ResponseDouble;
  getHeader: (name: string) => unknown;
  set: (field: string, value?: string | string[]) => ResponseDouble;
  header: (field: string, value?: string | string[]) => ResponseDouble;
  type: (type: string) => ResponseDouble;
  attachment: (filename?: string) => ResponseDouble;
}

/** Real Express apps handed to the registrars in the current test. */
const apps: Express[] = [];
const registrations = () => apps.flatMap((app) => registeredRoutes(app));

vi.mock("multer", () => {
  const multerMock = Object.assign(
    () => ({
      single: () => (_req: unknown, _res: unknown, callback: (error?: unknown) => unknown) => callback(),
    }),
    { memoryStorage: () => ({}) }
  );
  return { default: multerMock };
});

import { registerFactoryCompanyImportRoutes } from "../server/routes/factory/docs-users/companyImportRoutes";
import { registerGitImportRoutes } from "../server/routes/git/gitImportRoutes";
import { registerStockItemImportRoutes } from "../server/routes/stock/transfer-adj/imports";
import { registerOrderPdfRoutes } from "../server/routes/factory/customer-orders/pdf-export/order-pdf";
import { registerOrderBaleBulkImportRoutes } from "../server/routes/factory/customer-orders/bale-scanning/bulk-import";
import { registerLocationWhatsappScheduleRoutes } from "../server/routes/location/locationWhatsappScheduleRoutes";
import { registerFactoryLocationInventoryExportRoutes } from "../server/routes/factory/stock/locationInventoryExportRoutes";
import { registerWhatsAppFastSendRoutes } from "../server/routes/whatsapp-fast-send/whatsappFastSendRoutes";
import { registerWhatsAppRoutes } from "../server/routes/whatsapp/whatsappRoutes";

function fakeApp() {
  const app = express();
  apps.push(app);
  return app;
}

function responseDouble() {
  const headers = new Map<string, unknown>();
  const res: ResponseDouble = {
    statusCode: 200,
    body: undefined,
    headersSent: false,
    status: vi.fn((statusCode: number) => {
      res.statusCode = statusCode;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      res.headersSent = true;
      return res;
    }),
    send: vi.fn((body?: unknown) => {
      res.body = body;
      res.headersSent = true;
      return res;
    }),
    end: vi.fn((body?: unknown) => {
      res.body = body;
      res.headersSent = true;
      return res;
    }),
    setHeader: vi.fn((name: string, value: string | number | readonly string[]) => {
      headers.set(name.toLowerCase(), value);
      return res;
    }),
    getHeader: vi.fn((name: string) => headers.get(name.toLowerCase())),
    set: vi.fn(() => res),
    header: vi.fn(() => res),
    type: vi.fn(() => res),
    attachment: vi.fn(() => res),
  };
  return res;
}

async function invoke(method: string, path: string, req: FakeRequest) {
  const route = registrations().find((entry) => entry.method === method && entry.path === path);
  expect(route, `${method} ${path} must be registered`).toBeTruthy();
  const handler = route?.handlers.at(-1);
  if (!handler) throw new Error(`${method} ${path} has no handler`);
  const res = responseDouble();
  req.headers ??= {};
  req.params ??= {};
  req.query ??= {};
  req.body ??= {};
  req.session ??= {};
  req.get ??= () => undefined;
  req.protocol ??= "http";
  req.method ??= method;
  await handler(req as Request, res as Response, () => undefined);
  await Promise.resolve();
  await Promise.resolve();
  return res;
}

describe("Phase 33F auth, import, export and integration route guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apps.splice(0);
  });

  it("rejects invalid factory company-import payloads before any destructive import work", async () => {
    registerFactoryCompanyImportRoutes(fakeApp());

    let res = await invoke("POST", "/api/factory/import-company-data", {
      session: { currentCompanyId: 7 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No file uploaded" });

    res = await invoke("POST", "/api/factory/import-company-data", {
      session: { currentCompanyId: 7 },
      file: { buffer: Buffer.from("not-json") },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "Uploaded file is not valid JSON" });

    res = await invoke("POST", "/api/factory/import-company-data", {
      session: { currentCompanyId: 7 },
      file: { buffer: Buffer.from(JSON.stringify({ sourceCompanyId: 7, tables: {} })) },
    });
    expect(res.statusCode).toBe(400);
    expect(String((res.body as { message?: unknown } | undefined)?.message)).toContain(
      "Cannot import into the same company"
    );
  });

  it("requires a file and active company for GIT container imports", async () => {
    registerGitImportRoutes(fakeApp());

    let res = await invoke("POST", "/api/git/containers/import-excel", {
      session: { currentCompanyId: 7 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No file uploaded" });

    res = await invoke("POST", "/api/git/containers/import-excel", {
      session: {},
      file: { buffer: Buffer.from("placeholder") },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });
  });

  it("guards stock imports and grade/category workbook uploads", async () => {
    registerStockItemImportRoutes(fakeApp());

    let res = await invoke("POST", "/api/stock-items/import", { session: {}, body: { items: [] } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });

    res = await invoke("POST", "/api/stock-items/import", {
      session: { currentCompanyId: 7 },
      body: { items: "wrong-shape" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "Items must be an array" });

    res = await invoke("POST", "/api/stock-items/import-grade-category-template", {
      session: { currentCompanyId: 7 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No file uploaded" });
  });

  it("fails closed for factory PDF exports and bale bulk imports without valid tenant/order input", async () => {
    const app = fakeApp();
    registerOrderPdfRoutes(app);
    registerOrderBaleBulkImportRoutes(app);

    let res = await invoke("GET", "/api/factory/customer-orders/:id/export-pdf", {
      session: {},
      params: { id: "1" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });

    res = await invoke("GET", "/api/factory/customer-orders/:id/export-pdf", {
      session: { currentCompanyId: 7 },
      params: { id: "bad-id" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "Invalid id" });

    res = await invoke("POST", "/api/factory/customer-orders/:id/bales/bulk-import", {
      session: { currentCompanyId: 7 },
      params: { id: "1" },
      body: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "locationId and either items or refNumbers are required" });
  });

  it("rejects malformed or unscoped location WhatsApp schedules", async () => {
    registerLocationWhatsappScheduleRoutes(fakeApp());

    let res = await invoke("GET", "/api/locations/:locationId/whatsapp-schedule", {
      session: { currentCompanyId: 7 },
      params: { locationId: "bad" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ code: "INVALID_LOCATION_ID", message: "Invalid location ID" });

    res = await invoke("PUT", "/api/locations/:locationId/whatsapp-schedule", {
      session: {},
      params: { locationId: "3" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });
  });

  it("requires an active company for location inventory export", async () => {
    registerFactoryLocationInventoryExportRoutes(fakeApp());
    const res = await invoke("GET", "/api/factory/location-inventory/export/all", { session: {} });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });
  });

  it("guards fast WhatsApp attachment and account-statement endpoints", async () => {
    registerWhatsAppFastSendRoutes(fakeApp());

    let res = await invoke("GET", "/api/whatsapp/fast-file/:token", {
      params: { token: "missing-token" },
    });
    expect(res.statusCode).toBe(404);

    res = await invoke("POST", "/api/accounts/:accountId/send-statement-whatsapp", {
      session: { currentCompanyId: 7 },
      params: { accountId: "bad" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "Invalid id" });

    res = await invoke("POST", "/api/pos/send-whatsapp-pdf-upload", {
      session: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });
  });

  it("restricts the all-company WhatsApp export trigger to Admin/Owner and validates its date range", async () => {
    registerWhatsAppRoutes(fakeApp());
    const route = registrations().find(
      (entry) => entry.method === "POST" && entry.path === "/api/daily-export/trigger-whatsapp"
    );
    expect(route?.handlers).toHaveLength(4);
    const roleGuard = route?.handlers[1];
    if (!roleGuard) throw new Error("trigger-whatsapp role guard not registered");
    for (const role of ["Manager", "Accountant", "Viewer", "ERP Tester"]) {
      const res = responseDouble();
      const next = vi.fn();
      const req: FakeRequest = { user: { role } };
      await roleGuard(req as Request, res as Response, next);
      expect(next, role).not.toHaveBeenCalled();
      expect(res.statusCode, role).toBe(403);
    }
    for (const role of ["Admin", "Owner", "Developer"]) {
      const next = vi.fn();
      const req: FakeRequest = { user: { role } };
      await roleGuard(req as Request, responseDouble() as Response, next);
      expect(next, role).toHaveBeenCalledTimes(1);
    }
    const res = await invoke("POST", "/api/daily-export/trigger-whatsapp", {
      user: { role: "Admin" },
      body: { fromDate: "2026-01-01' OR '1'='1" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "Invalid date format. Use YYYY-MM-DD" });
  });

  it("requires company scope on WhatsApp recipient mutations", async () => {
    registerWhatsAppRoutes(fakeApp());

    let res = await invoke("GET", "/api/whatsapp/recipients", { session: {} });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });

    res = await invoke("POST", "/api/whatsapp/recipients", {
      session: { currentCompanyId: 7 },
      body: { chatId: "   " },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "chatId is required" });
  });
});
