/**
 * How the Retail POS is reached, rendered: /pos opens the exact-variant Retail
 * POS for Retail companies and the classic POS for everyone else; POS-role
 * cashiers land on it at / and /pos, managers reach it at /retail/pos (and reports at /retail/reports); and
 * keyboard-wedge scanners are read outside input fields. (A cashier's locked
 * store picker is in tests/ui/pos/retail-pos-sale.test.tsx.)
 */
import { fireEvent, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import POSPage from "@/pages/pos/POSPage";
import { PosRoutes } from "@/routes/PosRoutes";
import { Router as AppRouter } from "@/routes/AppRoutes";
import { useRetailBarcodeScanner } from "@/pages/pos/useRetailBarcodeScanner";
import type { AuthMe } from "@shared/apiTypes";
import { renderPage } from "./pageHarness";

vi.mock("@/pages/pos/RetailPOS", () => ({ default: () => <p>Retail POS screen</p> }));
vi.mock("@/pages/retail/RetailDashboard", () => ({ default: () => <p>Retail reports screen</p> }));
vi.mock("@/pages/pos/POS", () => ({ default: () => <p>Classic POS screen</p> }));
vi.mock("@/lazyPages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lazyPages")>()),
  RetailPOS: () => <p>Retail POS screen</p>,
  POS: () => <p>Classic POS screen</p>,
  POSContainerTracking: () => <p>Container tracking screen</p>,
}));

const AXE = { disableRules: ["region", "landmark-one-main", "page-has-heading-one"], reason: "route stubs" };
const user = (role: string) => ({ id: "u1", username: "cashier", role }) as unknown as AuthMe;

describe("Retail POS entry", () => {
  it("opens the Retail POS on /pos only for Retail companies", async () => {
    renderPage(<POSPage />, { company: { companyType: "retail" }, axe: AXE });
    expect(await screen.findByText("Retail POS screen")).toBeTruthy();
  });

  it("keeps the classic POS for other companies", async () => {
    renderPage(<POSPage />, { company: { companyType: "erp" }, axe: AXE });
    expect(await screen.findByText("Classic POS screen")).toBeTruthy();
  });

  it.each(["/", "/pos"])("lands a Retail POS-role cashier on the Retail POS at %s", async (route) => {
    renderPage(<PosRoutes user={user("POS")} />, { route, role: "POS", company: { companyType: "retail" }, axe: AXE });
    expect(await screen.findByText("Retail POS screen")).toBeTruthy();
  });

  it("keeps the classic POS routes for a non-Retail POS-role cashier", async () => {
    renderPage(<PosRoutes user={user("POS")} />, {
      route: "/pos",
      role: "POS",
      company: { companyType: "erp" },
      axe: AXE,
    });
    expect(await screen.findByText("Classic POS screen")).toBeTruthy();
  });

  it("lets a manager open the Retail POS at /retail/pos", async () => {
    renderPage(<AppRouter user={user("Admin")} />, {
      route: "/retail/pos",
      company: { companyType: "retail" },
      axe: AXE,
    });
    expect(await screen.findByText("Retail POS screen")).toBeTruthy();
  });

  it("opens Retail reports at /retail/reports", async () => {
    renderPage(<AppRouter user={user("Admin")} />, {
      route: "/retail/reports",
      company: { companyType: "retail" },
      axe: AXE,
    });
    expect(await screen.findByText("Retail reports screen")).toBeTruthy();
  });
});

describe("Retail inventory", () => {
  it("no longer advertises a separate POS link (cashiers reach it through /pos)", async () => {
    const { default: RetailInventory } = await import("@/pages/retail/RetailInventory");
    renderPage(<RetailInventory />, { company: { companyType: "retail" }, axe: AXE });
    expect(await screen.findByText("Retail Inventory")).toBeTruthy();
    expect(screen.queryByText(/Open POS/i)).toBeNull();
  });
});

describe("Retail barcode wedge scanner", () => {
  it("reads a scan typed outside inputs and ignores keystrokes inside one", () => {
    const onScan = vi.fn();
    renderHook(() => useRetailBarcodeScanner(onScan));
    const type = (target: Document | Element | Window | Node, text: string) => {
      for (const key of [...text, "Enter"]) fireEvent.keyDown(target, { key });
    };

    type(document.body, "600000000001");
    expect(onScan).toHaveBeenCalledWith("600000000001");

    const input = document.createElement("input");
    document.body.appendChild(input);
    type(input, "600000000002");
    expect(onScan).toHaveBeenCalledTimes(1);
    input.remove();
  });
});
