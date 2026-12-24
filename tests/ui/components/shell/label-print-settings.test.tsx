/** Choosing how labels print, and printing a test label through QZ Tray. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPaperFormat, LabelPrintSettings } from "@/components/LabelPrintSettings";
import { getPrinterName, getPrintMode } from "@/lib/zebraPrint";
import { renderPage } from "../../pageHarness";

let printers: string[];
let connected: boolean;
let printed: Array<{ printer: unknown; data: Array<{ data: string }> }>;

beforeEach(() => {
  printers = ["ZD420", "Office"];
  connected = true;
  printed = [];
  vi.stubGlobal("qz", {
    api: { setSha256Type: () => undefined },
    security: { setCertificatePromise: () => undefined, setSignaturePromise: () => undefined },
    websocket: {
      isActive: () => false,
      connect: async () => {
        if (!connected) throw new Error("refused");
      },
    },
    printers: { find: async () => printers },
    configs: { create: (printer: string) => printer },
    print: async (printer: unknown, data: Array<{ data: string }>) => {
      printed.push({ printer, data });
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

async function settings() {
  const page = renderPage(<LabelPrintSettings />, {
    // The settings open only once the server confirms the signed-in Admin may change them.
    api: (api) => api.post("/api/factory/print-settings-authorize", { authorized: true }),
  });
  await page.user.click(screen.getByRole("button", { name: "Print Settings" }));
  await screen.findByRole("dialog", { name: "Label Print Settings" });
  const pick = async (box: string, option: string | RegExp) => {
    await page.user.click(await screen.findByRole("combobox", { name: box }));
    await page.user.click(await screen.findByRole("option", { name: option }));
  };
  return { ...page, pick };
}

describe("Label print settings", () => {
  it("remembers the paper size", async () => {
    const page = await settings();
    expect(
      screen.getByText(/Each A4 sheet prints the logo at the top and bottom, one barcode label/)
    ).toBeInTheDocument();
    await page.pick("Paper Format", /^A5/);
    expect(screen.getByText(/Each bale prints 2 A5 portrait pages/)).toBeInTheDocument();
    expect(getPaperFormat()).toBe("A5");
  });

  it("finds the Zebra printer and prints a test label on it", async () => {
    const page = await settings();
    await page.pick("Print Mode", /^Zebra RAW/);
    expect(getPrintMode()).toBe("ZEBRA_RAW");
    expect(screen.getByRole("button", { name: /Print Test Label/ })).toBeDisabled();

    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled());
    await page.pick("Zebra Printer", "ZD420");
    expect(getPrinterName()).toBe("ZD420");
    await page.user.click(screen.getByRole("button", { name: /Print Test Label/ }));
    expect(await screen.findByText("Test label sent")).toBeInTheDocument();
    expect(printed).toHaveLength(1);
    expect(printed[0].printer).toBe("ZD420");
    expect(printed[0].data[0].data).toContain("^MD30");
  });

  it("says when no printer is found or QZ Tray is not running", async () => {
    printers = [];
    const page = await settings();
    await page.pick("Print Mode", /^Zebra RAW/);
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("No printers found")).toBeInTheDocument();

    connected = false;
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled());
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("Error loading printers")).toBeInTheDocument();
    expect(screen.getByText(/Cannot connect to QZ Tray/)).toBeInTheDocument();
    expect(printed).toEqual([]);
  });
});
