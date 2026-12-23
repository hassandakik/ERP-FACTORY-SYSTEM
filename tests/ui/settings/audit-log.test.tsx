/** Activity history: filters, day grouping, the detail dialog and the wording of each change. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { AuditLog } from "@/pages/settings/AuditLogAuditLog";
import { AuditLogDialog } from "@/pages/settings/AuditLogDialog";
import {
  actionBadgeVariant,
  actionLabel,
  fmtBusinessValue,
  getDetailsSentence,
  getRecordLabel,
  tableShortName,
} from "@/pages/settings/AuditLogUtils";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const LOG = "/api/audit-log";
const base = {
  companyId: 1,
  username: "maya",
  createdAt: "2026-05-02T09:30:00Z",
  tableName: "vouchers",
  action: "update",
};

function open(logs: (companyId: number) => unknown, options: RenderPageOptions = {}) {
  const page = renderPage(<AuditLog showHeading />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get(LOG, ({ query }) => (query.has("detailId") ? detail : logs(page?.session.company.id ?? 1)));
      options.api?.(api);
    },
  });
  return page;
}
const detail = {
  ...base,
  id: 1,
  companyName: "GC",
  companyCode: "GC1",
  recordIdentifier: "PV-7",
  changes: {
    voucherType: { new: "Payment" },
    amount: { old: "10", new: "25.5" },
    notes: { new: "Paid cash" },
    entries: {
      old: [
        { account: "Cash", debit: "0", credit: "10" },
        { account: "Fuel", debit: "10", credit: "0" },
      ],
      new: [
        { account: "Cash", debit: "0", credit: "25.5", narration: "corrected" },
        { account: "Repairs", debit: "25.5", credit: "0" },
      ],
    },
  },
};

describe("activity history", () => {
  it("groups activity by day, hides other companies' rows and opens the full change", async () => {
    const page = open((companyId) => ({
      logs: [
        { ...base, id: 1, companyId },
        { ...base, id: 2, companyId, username: null, userId: "abcdef1234", action: "delete" },
        { ...base, id: 3, companyId, createdAt: "2026-05-01T09:30:00Z", username: null },
        { ...base, id: 4, companyId: 999, username: "stranger" },
      ],
      total: 3,
      totalPages: 1,
      knownModules: ["vouchers"],
    }));
    expect(await screen.findByText("2 activities")).toBeInTheDocument();
    expect(screen.getByText("1 activity")).toBeInTheDocument();
    expect(screen.getByText("User #abcdef12")).toBeInTheDocument();
    expect(screen.queryByText("stranger")).toBeNull();
    await page.user.click(screen.getByText("maya"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("What changed")).toBeInTheDocument();
    expect(dialog.getByText("GC (GC1)")).toBeInTheDocument();
    expect(dialog.getAllByText("25.50").length).toBeGreaterThan(1);
    expect(dialog.getByText("Accounts added")).toBeInTheDocument();
    expect(dialog.getByText("Accounts removed")).toBeInTheDocument();
    expect(dialog.getByText("Accounts changed")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("filters on the server, keeps the cursor in the search box and resets", async () => {
    const page = open(() => ({ logs: [], total: 0, totalPages: 1, knownModules: ["stock_items"] }));
    expect(await screen.findByText(/^No activity found for/)).toBeInTheDocument();
    const search = screen.getByTestId("input-activity-search");
    await page.user.type(search, "maya");
    const params = () => page.api.callsTo("GET", LOG).map((call) => call.query);
    await waitFor(() => expect(params().at(-1)?.get("search")).toBe("maya"));
    expect(search).toHaveFocus();
    await waitFor(() => expect(screen.getByLabelText("Filter by module")).toBeEnabled());
    await page.user.click(screen.getByLabelText("Filter by module"));
    await page.user.click(await screen.findByRole("option", { name: "Stock Items" }));
    await waitFor(() => expect(params().at(-1)?.get("module")).toBe("stock_items"));
    await waitFor(() => expect(screen.getByLabelText("Filter by action")).toBeEnabled());
    await page.user.click(screen.getByRole("button", { name: "Reset" }));
    expect(search).toHaveValue("");
    expect(screen.getByLabelText("Filter by module")).toHaveTextContent("All modules");
  });

  it.each([
    [403, { message: "Nope" }, /do not have permission/],
    [409, { message: "Pick one", code: "AUDIT_COMPANY_REQUIRED" }, /still being confirmed/],
    [500, { message: "Down" }, /Error loading activity history/],
  ])("explains a %s answer", async (status, body, text) => {
    open(() => respond(status, body));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe("activity detail", () => {
  const show = (log: Record<string, unknown>) =>
    renderPage(<AuditLogDialog log={{ ...base, id: 1, ...log }} onClose={() => undefined} />);

  it("compares every line when a voucher posts to one account twice", () => {
    show({
      changes: {
        entries: {
          old: [
            { account: "Fuel", debit: "10" },
            { account: "Fuel", debit: "20" },
          ],
          new: [
            { account: "Fuel", debit: "15" },
            { account: "Fuel", debit: "20" },
            { account: "Fuel", debit: "5", credit: "x" },
          ],
        },
        amount: { old: 30, new: 40 },
      },
    });
    expect(screen.getByText(/Debit 10\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Debit 15\.00/)).toBeInTheDocument();
    expect(screen.getByText("Accounts added")).toBeInTheDocument();
    expect(screen.queryByText("Accounts removed")).toBeNull();
  });

  it("shows a deleted record, its item lines and nested details", () => {
    show({
      action: "delete",
      username: "unknown",
      userId: "abcdef123456",
      companyId: 4,
      changes: {
        item_added_1: { new: "Bolt x2" },
        item_removed_1: { old: "Nut x1" },
        item_changed_1: { new: "" },
        metadata: { new: { route: "/pos", tags: ["a", "b"], empty: [], rows: [{ quantity: 2 }] } },
        entries: { old: [{ account: "Cash", debit: "5" }] },
      },
    });
    expect(screen.getByText("Deleted record details")).toBeInTheDocument();
    expect(screen.getByText(/^User #abcdef12 deleted voucher/)).toBeInTheDocument();
    expect(screen.getByText("Company #4")).toBeInTheDocument();
    expect(screen.getByText("Bolt x2")).toBeInTheDocument();
    expect(screen.getByText("Nut x1")).toBeInTheDocument();
    expect(screen.getByText("a, b")).toBeInTheDocument();
    expect(screen.getByText("Item 1")).toBeInTheDocument();
    expect(screen.getByText("Cash")).toBeInTheDocument();
  });

  it("says when nothing was recorded, and words security events plainly", () => {
    const page = show({ action: "create", changes: null });
    expect(screen.getByText("No additional details were captured for this activity.")).toBeInTheDocument();
    page.unmount();
    show({
      action: "SECURITY:permission:check:denied",
      tableName: "security_events",
      changes: { kind: "permission", outcome: "denied", reasonCode: "NO_ROLE" },
    });
    expect(screen.getByText("Security event details")).toBeInTheDocument();
    expect(screen.getByText(/^maya: Permission check denied on/)).toBeInTheDocument();
  });

  it("lists activity as cards on a phone", async () => {
    const width = window.innerWidth;
    window.innerWidth = 390;
    window.dispatchEvent(new Event("resize"));
    try {
      const page = open((companyId) => ({ logs: [{ ...base, id: 1, companyId }], total: 1, totalPages: 1 }));
      const card = await screen.findByTestId("activity-card-1");
      expect(card).toHaveTextContent("Vouchers");
      await page.user.click(within(card).getByRole("button", { name: /^Open activity/ }));
      expect(await screen.findByRole("dialog")).toBeInTheDocument();
    } finally {
      window.innerWidth = width;
    }
  });
});

describe("activity wording", () => {
  it("names modules, actions and records", () => {
    expect(tableShortName("factory_mix_lines")).toBe("Mix Lines");
    expect(tableShortName("")).toBe("Unknown");
    expect(actionLabel("send_email")).toBe("Sent by Email");
    expect(actionLabel("reIndex")).toBe("Re Index");
    expect(actionLabel("")).toBe("—");
    expect(actionLabel("SECURITY:access:login:allowed")).toBe("Security Allowed");
    expect(actionLabel("SECURITY:access:login:rejected")).toBe("Security Denied");
    expect(actionLabel("SECURITY:access:login:noted")).toBe("Security Event");
    expect(
      ["void", "restore", "update", "SECURITY:a:b:denied", "SECURITY:a:b:allowed"].map(actionBadgeVariant)
    ).toEqual(["destructive", "default", "secondary", "destructive", "secondary"]);
    expect(getRecordLabel({ recordIdentifier: "x".repeat(70) })).toHaveLength(59);
    expect(getRecordLabel({ tableName: "vouchers", recordId: 7 })).toBe("Vouchers #7");
    expect(getRecordLabel({ tableName: "vouchers" })).toBe("Vouchers");
    expect(getRecordLabel({ action: "SECURITY:a:b:denied", changes: { targetType: "user", targetId: 4 } })).toBe(
      "User #4"
    );
  });

  it("summarises what changed", () => {
    expect(getDetailsSentence({ action: "create", tableName: "vouchers", changes: null })).toBe("Record created");
    expect(getDetailsSentence({ action: "rebuild", changes: {} })).toBe("Rebuild activity recorded");
    expect(
      getDetailsSentence({
        action: "update",
        changes: {
          amount: { old: 1, new: 2 },
          name: "New",
          code: { old: "A" },
          unit: "pc",
          item_added_1: { new: "Bolt" },
          items: { new: [1, 2] },
          entries: { old: [1] },
        },
      })
    ).toBe("Amount: 1.00 → 2.00; Name: New; Code: A — +1 more — 1 item change — 2 items — 1 accounting entry");
    expect(getDetailsSentence({ action: "SECURITY:a:b:denied", changes: { reason: "Wrong company" } })).toMatch(
      /— Wrong company$/
    );
  });

  it("shows counts as counts, and dates as dates", () => {
    expect(fmtBusinessValue("updated", 5)).toBe("5");
    expect(fmtBusinessValue("chargeDate", "2026-05-02")).toBe(
      new Date("2026-05-02").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    );
    expect(fmtBusinessValue("optional", true)).toBe("Optional");
    expect(fmtBusinessValue("active", false)).toBe("No");
    expect(fmtBusinessValue("tags", [])).toBe("None");
    expect(fmtBusinessValue("tags", ["a", 2])).toBe("a, 2");
    expect(fmtBusinessValue("tags", [{}])).toBe("1 item");
    expect(fmtBusinessValue("metadata", {})).toBe("—");
    expect(fmtBusinessValue("metadata", { a: 1, b: 2, c: 3, d: 4, e: 5 })).toBe("A: 1; B: 2; C: 3; D: 4; +1 more");
    expect(fmtBusinessValue("name", "")).toBe("—");
    expect(fmtBusinessValue("quantity", "1234.5")).toBe((1234.5).toLocaleString());
    expect(fmtBusinessValue("action", "login_check")).toBe("Login Check");
  });
});
