/** Supplier tracking defaults, export recipients and the group net position report. */
import { useState } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GroupNetPositionPage } from "@/pages/settings/GroupNetPositionPage";
import { RecipientsTab } from "@/pages/settings/RecipientsTab";
import { SupplierTrackingDefaultsTab } from "@/pages/settings/SupplierTrackingDefaultsTab";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

describe("Supplier tracking defaults", () => {
  const URL = "/api/tracking-defaults/suppliers";
  const supplier = {
    supplierId: 7,
    supplierName: "Nordic Textiles",
    supplierCode: "NOR",
    shopName: "Shop 1",
    agentName: null,
    dutyFee: null,
  };
  const other = { ...supplier, supplierId: 8, supplierName: "Atlas", supplierCode: "ATL", shopName: null };
  const open = (canManage: boolean, extra?: RenderPageOptions["api"]) =>
    renderPage(<SupplierTrackingDefaultsTab canManage={canManage} />, {
      api: (api) => {
        api.get(URL, { suppliers: [supplier, other], agentOptions: ["NAHLI"] });
        extra?.(api);
      },
    });

  it("saves only a changed supplier, with blanks as empty", async () => {
    const page = open(true, (api) => api.put(`${URL}/7`, {}));
    const save = await screen.findByTestId("button-save-tracking-default-7");
    expect(save).toBeDisabled();
    await page.user.clear(screen.getByTestId("input-tracking-shop-7"));
    await page.user.type(screen.getByTestId("input-tracking-agent-7"), " NAHLI ");
    await page.user.type(screen.getByTestId("input-tracking-duty-7"), "48.31");
    expect(screen.getByTestId("button-save-tracking-default-8")).toBeDisabled();
    await page.user.click(save);
    expect(await screen.findByText("Tracking default saved")).toBeInTheDocument();
    expect(page.sent("PUT", `${URL}/7`)).toEqual([
      { locationId: null, shopName: null, agentName: "NAHLI", dutyFee: "48.31" },
    ]);
  });

  it("finds suppliers by name or code", async () => {
    const page = open(true);
    const search = await screen.findByTestId("input-search-supplier-tracking-defaults");
    await screen.findByText("Atlas");
    await page.user.type(search, "nor");
    expect(screen.queryByText("Atlas")).not.toBeInTheDocument();
    await page.user.type(search, "x");
    expect(screen.getByText("No matching suppliers found.")).toBeInTheDocument();
  });

  it("reports what the backfill changed, and why a save or backfill failed", async () => {
    let refuse = false;
    const refused = respond(400, { message: "Not allowed now" });
    const page = open(true, (api) => {
      api.put(`${URL}/7`, refused);
      api.post("/api/tracking-defaults/backfill", () =>
        refuse ? refused : { containersUpdated: 4, shopsFilled: 3, agentsFilled: 2, dutiesFilled: 1 }
      );
    });
    const backfill = await screen.findByTestId("button-backfill-supplier-tracking-defaults");
    await page.user.click(backfill);
    expect(await screen.findByText(/^4 container\(s\) updated · 3 shop/)).toBeInTheDocument();
    refuse = true;
    await page.user.click(backfill);
    expect(await screen.findByText("Backfill failed")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-tracking-shop-7"), "A");
    await page.user.click(screen.getByTestId("button-save-tracking-default-7"));
    expect(await screen.findByText("Could not save tracking default")).toBeInTheDocument();
    expect(screen.getByTestId("input-tracking-shop-7")).toHaveValue("Shop 1A");
  });

  it("is read-only without access", async () => {
    open(false);
    expect(await screen.findByTestId("input-tracking-shop-7")).toBeDisabled();
    expect(screen.getByTestId("button-backfill-supplier-tracking-defaults")).toBeDisabled();
    expect(screen.getByText("Admin, Owner, or Developer access is required.")).toBeInTheDocument();
  });

  it("says when the mappings cannot be loaded", async () => {
    open(true, (api) => api.get(URL, respond(500, { message: "down" })));
    expect(await screen.findByText("Could not load supplier tracking defaults.")).toBeInTheDocument();
  });
});

describe("Export recipients", () => {
  const URL = "/api/export/recipients";
  const saveGmail = vi.fn();
  const group = { id: 1, name: "Daily Group", chatId: "1@g.us", active: true, isGroup: true };
  const contact = { ...group, id: 2, name: "Night Contact", active: false, isGroup: false };

  function Recipients({ configured }: { configured: boolean }) {
    const [gmailUser, setGmailUser] = useState("");
    const [gmailPassword, setGmailPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const state = { gmailUser, setGmailUser, gmailPassword, setGmailPassword, showPassword, setShowPassword };
    return (
      <RecipientsTab
        {...state}
        emailRecipients={
          configured ? [{ id: 3, email: "books@example.com", active: true, created_at: "2026-12-01T10:00:00Z" }] : []
        }
        waGroups={configured ? [group] : []}
        waRecipients={configured ? [group, contact] : []}
        dailyWaGroup={configured ? group : undefined}
        npWaGroup={configured ? group : undefined}
        savingGmail={false}
        saveGmailSettings={() => saveGmail(gmailUser, gmailPassword)}
      />
    );
  }

  it("adds an address with Enter or the button", async () => {
    let refuse = false;
    const page = renderPage(<Recipients configured={false} />, {
      api: (api) => api.post(URL, () => (refuse ? respond(400, { message: "Already added" }) : {})),
    });
    expect(screen.getByText("No recipients yet. Add an email address above.")).toBeInTheDocument();
    expect(screen.getAllByText("Not configured")).toHaveLength(2);
    const input = screen.getByTestId("input-new-recipient");
    await page.user.type(input, "{Enter}");
    expect(page.writes()).toEqual([]);
    await page.user.type(input, "a@example.com{Enter}");
    expect(await screen.findByText("Recipient added")).toBeInTheDocument();
    expect(input).toHaveValue("");
    refuse = true;
    await page.user.type(input, "b@example.com");
    await page.user.click(screen.getByTestId("button-add-recipient"));
    expect(await screen.findByText(/Already added/)).toBeInTheDocument();
    expect(input).toHaveValue("b@example.com");
    expect(page.sent("POST", URL)).toEqual([{ email: "a@example.com" }, { email: "b@example.com" }]);
  });

  it("removes an address only after confirmation", async () => {
    const page = renderPage(<Recipients configured />, {
      confirmHost: true,
      api: (api) => api.delete(`${URL}/3`, {}),
    });
    expect(screen.getByTestId("row-wa-recipient-1")).toHaveTextContent("Daily GroupGroup");
    expect(screen.getByTestId("row-wa-recipient-2")).toHaveTextContent("Night Contact");
    for (const answer of ["Cancel", "Remove"]) {
      expect(page.writes()).toEqual([]);
      await page.user.click(screen.getByTestId("button-remove-recipient-3"));
      await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: answer }));
    }
    expect(await screen.findByText("Recipient removed")).toBeInTheDocument();
    expect(page.writes()).toHaveLength(1);
  });

  it("keeps the Gmail password hidden until asked and saves both fields", async () => {
    const page = renderPage(<Recipients configured={false} />);
    await page.user.click(screen.getByRole("button", { name: "Show Advanced Settings" }));
    const password = await screen.findByTestId("input-gmail-password");
    await page.user.type(screen.getByTestId("input-gmail-user"), "sender@example.com");
    await page.user.type(password, "not-a-secret");
    expect(password).toHaveAttribute("type", "password");
    await page.user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    await page.user.click(screen.getByTestId("button-save-gmail"));
    expect(saveGmail).toHaveBeenCalledWith("sender@example.com", "not-a-secret");
    await page.user.click(screen.getByRole("button", { name: "Hide Advanced Settings" }));
    expect(screen.queryByTestId("input-gmail-user")).not.toBeInTheDocument();
  });
});

describe("Group net position", () => {
  const URL = "/api/stats/group-net-position";
  const line = (label: string, value: number, category: string, side: "forUs" | "onUs") => ({
    label,
    value,
    category,
    side,
  });
  const company = {
    companyId: 1,
    companyCode: "TC",
    companyName: "Test Co",
    companyType: "erp_trading",
    forUsTotal: 700,
    onUsTotal: 200,
    sideNetPosition: 500,
    netAdjustment: 0,
    netPosition: 500,
    netPositionLabel: "",
    forUsLines: [
      line("Petty cash", 100, "Cash", "forUs"),
      line("Warehouse stock", 650, "Inventory", "forUs"),
      line("Unsorted", -50, "", "forUs"),
    ],
    onUsLines: [line("Supplier A", 200, "Suppliers", "onUs")],
  };
  const indebted = {
    ...company,
    companyId: 2,
    companyCode: "BR",
    companyName: "Branch Co",
    forUsTotal: 0,
    onUsTotal: 900,
    netPosition: -900,
    forUsLines: [],
  };
  const report = {
    asOfDate: "2026-12-23",
    companyCount: 2,
    excludedCompanyTypes: [],
    companies: [company, indebted],
    totals: { forUsTotal: 700, onUsTotal: 1100, sideNetPosition: -400, netAdjustments: 0, netPosition: -400 },
    intercompany: { mode: "paired-elimination", additionalElimination: 0, note: "Paired balances are removed." },
  };
  const open = (extra?: RenderPageOptions["api"], options: RenderPageOptions = {}) => {
    const onBack = vi.fn();
    const page = renderPage(<GroupNetPositionPage onBack={onBack} />, {
      ...options,
      api: (api) => {
        api.get(URL, report);
        extra?.(api);
      },
    });
    return { page, onBack };
  };

  it("shows group totals and each company's balances, largest category first", async () => {
    const { page, onBack } = open();
    const card = within(await screen.findByTestId("group-net-company-1"));
    expect(card.getByText("erp trading")).toBeInTheDocument();
    const text = screen.getByTestId("group-net-company-1").textContent ?? "";
    expect(text.indexOf("Inventory")).toBeLessThan(text.indexOf("Cash"));
    expect(card.getByText("Other")).toBeInTheDocument();
    expect(card.getAllByText(/^-.*50(\.00)?$/).length).toBeGreaterThan(0);
    const branch = within(screen.getByTestId("group-net-company-2"));
    expect(branch.getByText("No balances on this side.")).toBeInTheDocument();
    await page.user.click(branch.getByRole("button"));
    expect(branch.queryByText("No balances on this side.")).not.toBeInTheDocument();
    expect(screen.getByText(/^Group total:/)).toHaveTextContent(/-.*400/);
    expect(screen.getByText("Paired balances are removed.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back to System Tools" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("asks for the chosen date, and for fresh figures on Refresh", async () => {
    const { page } = open();
    await screen.findByTestId("group-net-company-1");
    const date = screen.getByTestId("input-group-net-position-date");
    fireEvent.change(date, { target: { value: "2026-11-30" } });
    const last = () => page.api.callsTo("GET", URL).at(-1)?.query;
    await waitFor(() => expect(last()?.get("toDate")).toBe("2026-11-30"));
    expect(last()?.get("refresh")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled());
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(last()?.get("refresh")).toBe("1"));
  });

  it("retries a failed load and reports a failed export", async () => {
    let failing = true;
    const { page } = open((api) => {
      api.get(URL, () => (failing ? respond(500, { message: "Ledger offline" }) : report));
      api.get("/api/stats/group-net-position-excel", respond(500, { message: "No workbook" }));
    });
    expect(await screen.findByText("Group Net Position could not be loaded.")).toBeInTheDocument();
    failing = false;
    await page.user.click(screen.getByRole("button", { name: "Try Again" }));
    await screen.findByTestId("group-net-company-1");
    await page.user.click(screen.getByRole("button", { name: /excel/i }));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
  });

  it("offers a display-currency export only when another currency is shown", async () => {
    open(undefined, { currency: { base: "USD", display: "CFA", rate: 600, selected: "CFA" } });
    await screen.findByTestId("group-net-company-1");
    expect(screen.getByText(/are shown in\s+CFA/)).toBeInTheDocument();
    expect(screen.getAllByText(/420,000/).length).toBeGreaterThan(0);
  });
});
