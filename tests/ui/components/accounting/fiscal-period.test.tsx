/** Closing and reopening fiscal periods, and the management posting lock. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FiscalPeriodTab } from "@/components/FiscalPeriodTab";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const CLOSE = "/api/fiscal-period/close";
const closure = (id: number, over: object = {}) => ({
  id,
  companyId: 1,
  periodStartDate: "2025-01-01",
  periodEndDate: "2025-12-31",
  createdAt: "2026-01-10T00:00:00.000Z",
  totalIncome: "5000",
  totalExpense: "3500",
  netIncome: "1500",
  status: "closed",
  notes: null,
  ...over,
});
const unlocked = { supported: true, current: null };
const locked = {
  supported: true,
  current: { revision: 3, lockedThrough: "2026-04-30", baseline: { netPosition: 900 }, reason: "" },
};

/** What the closures route answers: the closure history, or the management lock with ?management=1. */
interface Books {
  closures?: () => object;
  lock?: () => object;
}
function renderFiscal(books: Books = {}, options: RenderPageOptions = {}, userRole = "Admin") {
  const { closures = () => [], lock = () => unlocked } = books;
  return renderPage(<FiscalPeriodTab currentCompanyId={1} userRole={userRole} />, {
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get("/api/ledger-accounts", [
        { id: 41, companyId: 1, code: "RE", name: "Retained Earnings" },
        { id: 42, companyId: 2, code: "RE2", name: "Other company" },
      ]);
      api.get("/api/fiscal-period/closures", ({ query }) => (query.get("management") ? lock() : closures()));
      options.api?.(api);
    },
  });
}

describe("Closing a period", () => {
  it("validates the form, confirms it, and posts exactly what was reviewed", async () => {
    const page = renderFiscal();
    expect(await screen.findByText("No fiscal periods have been closed yet.")).toBeInTheDocument();
    const submit = screen.getByTestId("button-close-period");
    await waitFor(() => expect(submit).toBeEnabled());
    await page.user.click(submit);
    expect(await screen.findByText("Start date is required")).toBeInTheDocument();
    expect(screen.getByText("Retained earnings account is required")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Period Start Date *"), { target: { value: "2026-12-31" } });
    fireEvent.change(screen.getByLabelText("Period End Date *"), { target: { value: "2026-01-01" } });
    await page.user.click(screen.getByTestId("select-retained-earnings"));
    expect(screen.queryByText("Other company")).not.toBeInTheDocument();
    await page.user.click(await screen.findByRole("option", { name: /Retained Earnings/ }));
    await page.user.click(submit);
    expect(await screen.findByText("Start date must be before or equal to end date")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Period Start Date *"), { target: { value: "2025-01-01" } });
    await page.user.type(screen.getByLabelText("Notes (Optional)"), "Audited");
    await page.user.click(submit);

    let dialog = within(await screen.findByTestId("dialog-confirm-close"));
    expect(dialog.getByText(/Retained Earnings \(RE\)/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(submit);
    dialog = within(await screen.findByTestId("dialog-confirm-close"));
    page.api.post(CLOSE, respond(409, { message: "Draft vouchers remain" }));
    await page.user.click(dialog.getByTestId("button-confirm-close"));
    expect(await screen.findByText("Draft vouchers remain")).toBeInTheDocument();
    page.api.post(CLOSE, { ok: true });
    await page.user.click(submit);
    await page.user.click(await screen.findByTestId("button-confirm-close"));
    expect(await screen.findByText("Fiscal Period Closed")).toBeInTheDocument();
    const body = {
      periodStartDate: "2025-01-01",
      periodEndDate: "2026-01-01",
      retainedEarningsAccountId: 41,
      notes: "Audited",
    };
    expect(page.sent("POST", CLOSE)).toEqual([body, body]);
    expect(screen.getByLabelText("Notes (Optional)")).toHaveValue("");
  });

  it("is read-only for a role that may not close periods", async () => {
    renderFiscal({}, {}, "Normal User");
    expect(await screen.findByText("Read-Only Access")).toBeInTheDocument();
    expect(screen.getByTestId("button-close-period")).toBeDisabled();
    expect(screen.queryByText(/Management accounting lock/)).not.toBeInTheDocument();
  });

  it("asks for a company first", () => {
    renderPage(<FiscalPeriodTab currentCompanyId={undefined} userRole="Admin" />);
    expect(screen.getByText("Please select a company to manage fiscal periods.")).toBeInTheDocument();
  });
});

describe("History", () => {
  it("lists closures and reopens only the latest one, with a reason", async () => {
    const page = renderFiscal(
      { closures: () => [closure(8, { notes: "FY25" }), closure(7, { netIncome: "-20" })] },
      { api: (api) => api.post("/api/fiscal-period/8/reopen", respond(409, { message: "Later vouchers exist" })) }
    );
    expect(await screen.findByTestId("text-net-income-8")).toHaveTextContent("+$1,500");
    expect(screen.getByTestId("text-net-income-7")).toHaveTextContent("$-20");
    expect(screen.getByTestId("text-notes-8")).toHaveTextContent("FY25");
    expect(screen.queryByTestId("button-reopen-7")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-reopen-8"));
    await page.user.click(await screen.findByTestId("button-cancel-reopen"));
    await page.user.click(screen.getByTestId("button-reopen-8"));
    const confirm = await screen.findByTestId("button-confirm-reopen");
    expect(confirm).toBeDisabled();
    await page.user.type(screen.getByTestId("input-reopen-reason"), "Late invoice");
    await page.user.click(confirm);
    expect(await screen.findByText("Later vouchers exist")).toBeInTheDocument();
    page.api.post("/api/fiscal-period/8/reopen", { ok: true });
    await page.user.click(screen.getByTestId("button-confirm-reopen"));
    expect(await screen.findByText("Fiscal Period Reopened")).toBeInTheDocument();
    expect(page.sent("POST", "/api/fiscal-period/8/reopen")).toEqual([
      { reason: "Late invoice" },
      { reason: "Late invoice" },
    ]);
    await waitFor(() => expect(screen.queryByTestId("button-confirm-reopen")).not.toBeInTheDocument());
  });

  it("offers to try again when the history cannot be loaded", async () => {
    let fail = true;
    const page = renderFiscal({ closures: () => (fail ? respond(400, { message: "x" }) : [closure(8)]) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    fail = false;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-closure-8")).toBeInTheDocument();
  });
});

describe("Management posting lock", () => {
  const preview = {
    current: { revision: 2, lockedThrough: null, baseline: null, reason: "" },
    lockedThrough: "2026-05-31",
    snapshot: { netPosition: 750, forUs: { total: 1000 }, onUs: { total: 250 } },
    snapshotHash: "hash-1",
  };

  it("previews the opening, then locks exactly the reviewed snapshot once confirmed", async () => {
    let state: object = unlocked;
    const page = renderFiscal(
      { lock: () => state },
      {
        api: (api) =>
          api.post(CLOSE, ({ body }) => (JSON.stringify(body).includes("preview") ? preview : { ok: true })),
      }
    );
    expect(await screen.findByText("No management lock is active.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Lock through date"), { target: { value: "2026-05-31" } });
    expect(screen.getByRole("button", { name: "Lock period" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Preview opening" }));
    expect(await screen.findByText(/Assets USD 1,000 · Liabilities USD 250/)).toBeInTheDocument();
    // Another date needs its own preview.
    fireEvent.change(screen.getByLabelText("Lock through date"), { target: { value: "2026-05-30" } });
    expect(screen.queryByText(/Assets USD/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Lock through date"), { target: { value: "2026-05-31" } });
    await page.user.click(screen.getByRole("button", { name: "Preview opening" }));
    await screen.findByText(/Assets USD/);
    await page.user.click(screen.getByRole("button", { name: "Lock period" }));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(page.sent("POST", CLOSE)).toHaveLength(2);
    await page.user.click(screen.getByRole("button", { name: "Lock period" }));
    state = locked;
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText("2026-05-31")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Management posting lock saved")).toBeInTheDocument();
    expect(await screen.findByText(/Locked through 2026-04-30 · Actual opening USD 900/)).toBeInTheDocument();
    expect(page.sent("POST", CLOSE).slice(1)).toEqual([
      { managementAction: "preview", periodEndDate: "2026-05-31", expectedRevision: 0 },
      {
        managementAction: "lock",
        periodEndDate: "2026-05-31",
        notes: "Lock management postings through 2026-05-31",
        expectedRevision: 2,
        expectedSnapshotHash: "hash-1",
      },
    ]);
  });

  it("reopens a lock with a reason, and shows a refusal", async () => {
    const page = renderFiscal(
      { lock: () => locked },
      { api: (api) => api.post(CLOSE, respond(409, { message: "Revision changed" })) }
    );
    await page.user.type(await screen.findByLabelText("Reason for reopening"), " Audit fix ");
    await page.user.click(screen.getByRole("button", { name: "Reopen lock" }));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Reopen lock" }));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Revision changed")).toBeInTheDocument();
    expect(page.sent("POST", CLOSE)).toEqual([{ managementAction: "reopen", notes: "Audit fix", expectedRevision: 3 }]);
  });

  it("is hidden where it is not supported and says so when its state cannot be read", async () => {
    renderFiscal({ lock: () => ({ supported: false, current: null }) });
    await waitFor(() => expect(screen.queryByText(/Management accounting lock/)).not.toBeInTheDocument());
  });

  it("asks to refresh when the lock state cannot be read", async () => {
    renderFiscal({ lock: () => respond(400, { message: "x" }) });
    expect(await screen.findByText("Management lock unavailable. Refresh before changing it.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview opening" })).toBeDisabled();
  });
});
