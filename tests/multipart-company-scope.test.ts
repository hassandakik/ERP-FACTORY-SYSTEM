import express from "express";
import request from "supertest";
import { z } from "zod";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { memoryUpload } = await vi.hoisted(async () => {
  const { default: multerModule } = await import("multer");
  return { memoryUpload: multerModule({ storage: multerModule.memoryStorage() }) };
});

vi.mock("../server/routes/factory-intelligence/_helpers", async (importActual) => ({
  ...(await importActual<typeof import("../server/routes/factory-intelligence/_helpers")>()),
  balePhotoUpload: memoryUpload,
}));

vi.mock("../server/routes/factory-workers/_helpers", async (importActual) => ({
  ...(await importActual<typeof import("../server/routes/factory-workers/_helpers")>()),
  workerUpload: memoryUpload,
  writeDaybookEntry: vi.fn(async () => undefined),
}));

import { emptyQuery, validateRequest } from "../server/lib/validateRequest";
import { workerPhotoInput } from "../server/routes/factory-workers/factoryWorkerWriteSchemas";
import { registerFactoryWorkerPhotoRoutes } from "../server/routes/factory-workers/photos";
import { registerFactoryBaleTracePhotoRoutes } from "../server/routes/factory-intelligence/bale-trace-photos";

type SessionShape = { userId: number; username: string; currentRole: string; currentCompanyId: number; factoryCompanyId?: number };

function appWithSession(session: SessionShape) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { ...session } as unknown as typeof req.session;
    next();
  });
  return app;
}

const companySeven: SessionShape = { userId: 1, username: "u", currentRole: "User", currentCompanyId: 7, factoryCompanyId: 7 };
const passThrough = (_req: express.Request, _res: express.Response, next: express.NextFunction) => next();

describe("validateRequest re-checks companyId on multipart forms", () => {
  const schemas = {
    query: emptyQuery,
    body: z.strictObject({ companyId: z.string().optional(), note: z.string().optional() }),
  };

  function buildApp(session: SessionShape) {
    const app = appWithSession(session);
    app.post("/upload", memoryUpload.single("file"), validateRequest(schemas), (req, res) => {
      res.json({ ok: true, body: req.body });
    });
    return app;
  }

  it("refuses a companyId form field for another company", async () => {
    const response = await request(buildApp(companySeven))
      .post("/upload")
      .field("companyId", "8")
      .attach("file", Buffer.from("x"), "a.png");
    expect(response.status).toBe(403);
    expect(response.body.ok).toBeUndefined();
  });

  it("accepts the session company and forms without companyId", async () => {
    const same = await request(buildApp(companySeven))
      .post("/upload")
      .field("companyId", "7")
      .attach("file", Buffer.from("x"), "a.png");
    expect(same.status).toBe(200);

    const none = await request(buildApp(companySeven))
      .post("/upload")
      .field("note", "hello")
      .attach("file", Buffer.from("x"), "a.png");
    expect(none.status).toBe(200);
  });

  it("rejects an invalid companyId form field", async () => {
    const response = await request(buildApp(companySeven))
      .post("/upload")
      .field("companyId", "abc")
      .attach("file", Buffer.from("x"), "a.png");
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("COMPANY_ID_INVALID");
  });

  it("leaves JSON requests to the request-level guard", async () => {
    const response = await request(buildApp(companySeven)).post("/upload").send({ companyId: "8" });
    expect(response.status).toBe(200);
  });
});

describe("worker photo upload uses only the session company", () => {
  it("does not accept companyId in the multipart body", () => {
    expect(workerPhotoInput.body.safeParse({ companyId: "7" }).success).toBe(false);
    expect(workerPhotoInput.body.safeParse({}).success).toBe(true);
  });

  const update = vi.fn();
  const returning = vi.fn();
  const db = {
    update: update.mockImplementation(() => ({
      set: () => ({ where: () => ({ returning }) }),
    })),
  };

  beforeEach(() => {
    update.mockClear();
    returning.mockReset();
  });

  function buildApp() {
    const app = appWithSession(companySeven);
    registerFactoryWorkerPhotoRoutes(app, passThrough, db as never);
    return app;
  }

  it("refuses another company's id sent as a form field before touching the database", async () => {
    const response = await request(buildApp())
      .post("/api/factory/workers/5/photo")
      .field("companyId", "8")
      .attach("photo", Buffer.from("x"), "a.png");
    expect(response.status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("updates the worker in the session company", async () => {
    returning.mockResolvedValue([{ id: 5, fullName: "W" }]);
    const response = await request(buildApp())
      .post("/api/factory/workers/5/photo")
      .attach("photo", Buffer.from("x"), "a.png");
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe("bale photo upload checks the bale belongs to the session company", () => {
  const selectWhere = vi.fn();
  const insert = vi.fn();
  const db = {
    select: () => ({ from: () => ({ where: selectWhere }) }),
    insert: insert.mockImplementation(() => ({
      values: () => ({ returning: async () => [{ id: 1 }] }),
    })),
  };

  beforeEach(() => {
    selectWhere.mockReset();
    insert.mockClear();
  });

  function buildApp() {
    const app = appWithSession(companySeven);
    registerFactoryBaleTracePhotoRoutes(app, passThrough, db as never);
    return app;
  }

  it("refuses another company's id sent as a form field", async () => {
    const response = await request(buildApp())
      .post("/api/factory/bales/9/photos")
      .field("companyId", "8")
      .attach("photo", Buffer.from("x"), "a.png");
    expect(response.status).toBe(403);
    expect(insert).not.toHaveBeenCalled();
  });

  it("returns 404 for a bale outside the session company", async () => {
    selectWhere.mockResolvedValue([]);
    const response = await request(buildApp())
      .post("/api/factory/bales/9/photos")
      .attach("photo", Buffer.from("x"), "a.png");
    expect(response.status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
  });

  it("stores the photo when the bale belongs to the session company", async () => {
    selectWhere.mockResolvedValue([{ id: 9 }]);
    const response = await request(buildApp())
      .post("/api/factory/bales/9/photos")
      .attach("photo", Buffer.from("x"), "a.png");
    expect(response.status).toBe(200);
    expect(insert).toHaveBeenCalledTimes(1);
  });
});
