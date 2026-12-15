/**
 * POS container tracking (client/src/pages/pos/POSContainerTracking.tsx): the
 * on-the-way containers for the cashier's shop, KPIs, filters and the
 * "left port" date a cashier records.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import POSContainerTracking from "@/pages/pos/POSContainerTracking";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

function localISO(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function container(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    containerNumber: `MSKU${id}`,
    supplierName: "Coast Supplies",
    supplierCode: "CS",
    status: "On Water",
    eta: "2026-12-20",
    portDepartureDate: null,
    numberPlate: null,
    trackingLocation: null,
    agent: "Ali",
    transporter: "FastTruck",
    docReceived: false,
    docsSentDate: null,
    ...overrides,
  };
}

const CONTAINERS = [
  container(1, { numberPlate: "ABZ 123", docReceived: true, portDepartureDate: localISO(4) }),
  container(2, {
    supplierCode: "NB",
    status: "At Border",
    docReceived: true,
    docsSentDate: "2026-11-30",
    transporter: "SlowTruck",
  }),
  container(3, { supplierCode: null, supplierName: "Delta Freight" }),
];

function openTracking(options: RenderPageOptions = {}) {
  return renderPage(<POSContainerTracking posUser={{ currentCompanyId: 1, assignedLocationId: 7 }} />, {
    role: "POS",
    ...options,
    api: (api) => {
      api.get("/api/pos/containers-otw", {
        assignedLocation: { id: 7, name: "Market Shop", code: "SH" },
        total: CONTAINERS.length,
        containers: CONTAINERS,
      });
      options.api?.(api);
    },
  });
}

function kpi(label: string) {
  return defined(screen.getByText(label).parentElement, "getByText(label).parentElement");
}

describe("POS container tracking", () => {
  it("summarises the shop's containers on the way", async () => {
    openTracking();
    expect(await screen.findByTestId("row-pos-container-1")).toHaveTextContent("MSKU1");
    expect(kpi("Active")).toHaveTextContent("3");
    expect(kpi("Truck Assigned")).toHaveTextContent("1");
    expect(kpi("Docs Received")).toHaveTextContent("2");
    expect(kpi("Docs To Send")).toHaveTextContent("1");
    expect(screen.getByTestId("days-since-port-departure-1")).toHaveTextContent("4");
    expect(screen.getByTestId("days-since-port-departure-2")).toHaveTextContent("—");
  });

  it("shows placeholders while loading", () => {
    openTracking({ api: (api) => api.get("/api/pos/containers-otw", () => new Promise(() => undefined)) });
    expect(kpi("Active")).toHaveTextContent("—");
    expect(screen.queryByTestId("row-pos-container-1")).toBeNull();
  });

  it("reports why containers could not load", async () => {
    openTracking({
      api: (api) => api.get("/api/pos/containers-otw", respond(403, { message: "No location assigned" })),
    });
    expect(await screen.findByText("Could not load containers")).toBeInTheDocument();
    expect(screen.getAllByText("No location assigned").length).toBeGreaterThan(0);
  });

  it("filters by search and by document status", async () => {
    const page = openTracking();
    await screen.findByTestId("row-pos-container-1");
    await page.user.type(screen.getByTestId("input-pos-container-search"), "delta");
    expect(screen.getByTestId("row-pos-container-3")).toBeInTheDocument();
    expect(screen.queryByTestId("row-pos-container-1")).toBeNull();
    await page.user.click(defined(screen.getByText("Clear").closest("button"), "getByText('Clear').closest('button')"));
    await page.user.click(screen.getByTestId("select-pos-container-docs"));
    await page.user.click(await screen.findByRole("option", { name: "Received, not sent" }));
    expect(screen.getByTestId("row-pos-container-1")).toBeInTheDocument();
    expect(screen.queryByTestId("row-pos-container-2")).toBeNull();
    expect(screen.queryByTestId("row-pos-container-3")).toBeNull();
  });

  it("opens a container's detail page", async () => {
    const page = openTracking();
    await page.user.click(await screen.findByTestId("link-pos-container-2"));
    expect(page.path()).toBe("/pos-containers/2");
  });

  it("saves the date a container left port with the exact request", async () => {
    let saved: string | null = null;
    const page = openTracking({
      api: (api) => {
        api.get("/api/pos/containers-otw", () => ({
          assignedLocation: { id: 7, name: "Market Shop", code: "SH" },
          total: 3,
          containers: CONTAINERS.map((row) => (row.id === 3 ? { ...row, portDepartureDate: saved } : row)),
        }));
        api.patch("/api/pos/containers-otw/:id/departure-date", ({ body }) => {
          saved = (body as { portDepartureDate: string }).portDepartureDate;
          return { id: 3, portDepartureDate: saved };
        });
      },
    });
    const input = await screen.findByTestId("input-port-departure-3");
    expect(input).toHaveAccessibleName("Date MSKU3 left the port");
    await page.user.type(input, localISO(2));
    await page.user.click(screen.getByTestId("button-save-port-departure-3"));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/pos/containers-otw/3/departure-date")).toEqual([
        { portDepartureDate: localISO(2) },
      ])
    );
    expect(await screen.findByText("Departure date saved")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("days-since-port-departure-3")).toHaveTextContent("2"));
  });

  it("will not save a departure date in the future", async () => {
    const page = openTracking();
    const input = await screen.findByTestId("input-port-departure-3");
    await page.user.type(input, localISO(-3));
    expect(screen.getByTestId("button-save-port-departure-3")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-save-port-departure-3"));
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused departure date", async () => {
    const page = openTracking({
      api: (api) =>
        api.patch("/api/pos/containers-otw/:id/departure-date", respond(403, { message: "Read-only POS account" })),
    });
    await page.user.type(await screen.findByTestId("input-port-departure-3"), localISO(1));
    await page.user.click(screen.getByTestId("button-save-port-departure-3"));
    expect(await screen.findByText("Could not save departure date")).toBeInTheDocument();
    expect(screen.getByText("Read-only POS account")).toBeInTheDocument();
  });
});
