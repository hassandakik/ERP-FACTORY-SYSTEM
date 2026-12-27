import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { sendHttpError } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import { SERVER_ERROR_MESSAGE, redactServerErrorBody, serverErrorRedaction } from "./serverErrorRedaction";

function app(enabled: boolean) {
  const server = express();
  server.use((req, _res, next) => {
    Object.assign(req, { requestId: "req-123" });
    next();
  });
  server.use(serverErrorRedaction({ enabled }));
  server.get("/leak", (_req, res) => {
    res
      .status(500)
      .json({ message: 'relation "vouchers" violates constraint vouchers_pkey', code: "X1", stack: "at db" });
  });
  server.get("/own-message", (_req, res) => {
    sendHttpError(res, new Error("connect ECONNREFUSED 10.0.0.1"), { message: "Unable to load the ledger." });
  });
  server.get("/send", (_req, res) => {
    res.status(500).send({ error: "password authentication failed for user erp" });
  });
  server.get("/bad", (_req, res) => {
    res.status(400).json({ message: "Amount must be positive" });
  });
  server.get("/down", (_req, res) => {
    res.status(503).json({ message: "Service temporarily unavailable — please retry." });
  });
  return server;
}

describe("serverErrorRedaction", () => {
  it("replaces internal 500 text with a generic message and the request id, keeping other fields", async () => {
    const res = await request(app(true)).get("/leak");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: "X1", message: SERVER_ERROR_MESSAGE, requestId: "req-123" });
  });

  it("sends a route's own message, and still logs which request failed", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const res = await request(app(true)).get("/own-message");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Unable to load the ledger.", requestId: "req-123" });
    expect(log).toHaveBeenCalledWith(
      "Explained error response",
      expect.objectContaining({ path: "/own-message", requestId: "req-123", error: "Unable to load the ledger." })
    );
    log.mockRestore();
  });

  it("covers res.send with an object body", async () => {
    const res = await request(app(true)).get("/send");
    expect(res.body).toEqual({ message: SERVER_ERROR_MESSAGE, requestId: "req-123" });
    expect(JSON.stringify(res.body)).not.toContain("password");
  });

  it("leaves deliberate 4xx and 503 answers alone", async () => {
    expect((await request(app(true)).get("/bad")).body).toEqual({ message: "Amount must be positive" });
    expect((await request(app(true)).get("/down")).body.message).toMatch(/temporarily unavailable/);
  });

  it("passes the real message through outside production", async () => {
    const res = await request(app(false)).get("/leak");
    expect(res.body.message).toContain("vouchers_pkey");
  });

  it("leaves non-object bodies unchanged", () => {
    expect(redactServerErrorBody("plain", "r").body).toBe("plain");
    expect(redactServerErrorBody([1], "r").body).toEqual([1]);
    expect(redactServerErrorBody({ message: "x" }, undefined).body).toEqual({ message: SERVER_ERROR_MESSAGE });
  });
});
