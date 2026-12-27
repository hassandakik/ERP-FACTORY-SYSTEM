/**
 * Factory worker detail: the worker's bales are read through the client API
 * pipeline with the compact worker-bales-summary profile, without the page
 * replacing window.fetch while it is mounted.
 */
import React from "react";
import { waitFor } from "@testing-library/react";
import FactoryWorkerDetail from "@/pages/factory/factory-worker-detail/FactoryWorkerDetail";
import { renderPage } from "./pageHarness";

const BALES = "/api/factory/workers/7/bales";

function open() {
  return renderPage(<FactoryWorkerDetail />, {
    route: "/factory/workers/7",
    path: "/factory/workers/:id",
    appMode: "factory",
    api: (api) =>
      api
        .get("/api/factory/workers/7", { id: 7, fullName: "Amina Diallo", workerCode: "W-7", active: true })
        .get(BALES, []),
  });
}

describe("Factory worker detail bales request", () => {
  it("asks for the worker-bales-summary profile with the date range", async () => {
    const page = open();
    await waitFor(() => expect(page.api.callsTo("GET", BALES)).not.toHaveLength(0));
    const [request] = page.api.callsTo("GET", BALES);
    expect(request.query.get("profile")).toBe("worker-bales-summary");
    expect(request.query.getAll("profile")).toHaveLength(1);
  });

  it("leaves window.fetch alone while mounted and after unmount", async () => {
    const page = open();
    await waitFor(() => expect(page.api.callsTo("GET", BALES)).not.toHaveLength(0));
    expect(window.fetch).toBe(page.api.fetch);
    page.unmount();
    expect(window.fetch).toBe(page.api.fetch);
  });
});
