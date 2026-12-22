import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCustomSimulation } from "../server/services/security/customSimulationInput.ts";

test("simulation accepts only a concrete API method/path and reviewed query fields", () => {
  assert.deepEqual(parseCustomSimulation("GET", "/api/stock-items?profile=offline-pages&companyId=42"), {
    method: "GET",
    path: "/api/stock-items",
    profile: "offline-pages",
    explicitCompanyId: 42,
    displayPath: "/api/stock-items?profile=offline-pages&companyId=42",
  });
  for (const path of [
    "https://erp.example/api/stock-items",
    "//api/stock-items",
    "/api/../admin",
    "/api/stock-items/:id",
    "/api/stock-items?companyId=1&companyId=2",
    "/api/stock-items?companyId=9007199254740992",
    "/api/stock-items?profile=raw",
    "/api/stock-items?token=a",
    "/api/stock-items#foo",
    "/api/stock-items?companyId[]=3",
    "/api/%2e%2e",
    "/api/stock-items?companyId=-1",
    "/api/stock-items?companyId=0",
  ])
    assert.equal(parseCustomSimulation("GET", path), null, path);
  assert.equal(parseCustomSimulation("TRACE", "/api/stock-items"), null);
  assert.equal(parseCustomSimulation(["GET"], "/api/stock-items"), null);
});
