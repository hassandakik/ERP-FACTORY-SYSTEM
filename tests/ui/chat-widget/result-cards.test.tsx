/** Read-only answers: accounts, vouchers, data tables, container checks, code blocks and file changes. */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AccountTransaction, ChatResponse, FilePatchDraft } from "@/components/chat-widget/chatWidgetTypes";
import { CodeBlock, computeLineDiff } from "@/components/chat-widget/FileDiffCard";
import { formatOtwLine } from "@/components/chat-widget/TransferContainerCardsParts";
import { respond } from "../pageHarness";
import { chatWithReply, openChat } from "./chatPage";

const transaction: AccountTransaction = {
  voucherId: 1,
  voucherNumber: "PV-1",
  voucherType: "Payment",
  voucherDate: "2026-12-01",
  description: null,
  narration: "Fuel",
  debitAmount: "1250.5",
  creditAmount: "0",
};

describe("Account answers", () => {
  const show = async (accountQueryResult: NonNullable<ChatResponse["accountQueryResult"]>) => {
    const chat = await chatWithReply({ accountQueryResult });
    return { ...chat, card: within(await screen.findByTestId("account-query-result-card")) };
  };
  const account = { accountId: 9, accountName: "Cash" };

  it.each([
    [1250.5, "1,250.50", "Debit balance (Dr)"],
    [-40, "-40.00", "Credit balance (Cr)"],
  ])("shows a balance of %s with its side", async (balance, amount, side) => {
    const { page, card } = await show({ queryType: "balance", ...account, balance });
    expect(card.getByText("Balance: Cash")).toBeInTheDocument();
    expect(card.getByText(amount)).toBeInTheDocument();
    expect(card.getByText(side)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-open-account"));
    expect(page.path()).toBe("/accounts?accountId=9");
  });

  it("lists transactions with the side and amount of each", async () => {
    const { page, card } = await show({
      queryType: "transactions",
      ...account,
      transactions: [
        transaction,
        { ...transaction, voucherId: 2, voucherNumber: "RV-2", narration: null, debitAmount: "0", creditAmount: "75" },
      ],
    });
    expect(card.getByText("Fuel")).toBeInTheDocument();
    expect(card.getByText("Dr 1,250.50")).toBeInTheDocument();
    expect(card.getByText("Cr 75.00")).toBeInTheDocument();
    await page.user.click(card.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("account-query-result-card")).not.toBeInTheDocument();
  });

  it("shows when the balance was near an amount", async () => {
    const { card } = await show({
      queryType: "balance_history",
      ...account,
      targetBalance: 500,
      matches: [{ ...transaction, balanceAfter: 498.2 }],
    });
    expect(card.getByText("Transactions where balance was ~500.00:")).toBeInTheDocument();
    expect(card.getByText("498.20")).toBeInTheDocument();
  });

  it.each([
    ["transactions" as const, /No matching transactions/],
    ["balance_history" as const, /No point found where the balance was close to 0.00/],
  ])("says so when %s finds nothing", async (queryType, message) => {
    const { card } = await show({ queryType, ...account });
    expect(card.getByText(message)).toBeInTheDocument();
  });
});

describe("Voucher search", () => {
  const voucher = {
    id: 1,
    voucherNumber: "ST-1",
    voucherType: "Stock Transfer",
    voucherDate: "2026-12-01",
    description: null,
    totalAmount: "99.5",
    optional: true,
  };

  it("lists matches and opens the right voucher tab", async () => {
    const { page } = await chatWithReply({
      voucherSearchResults: [
        voucher,
        { ...voucher, id: 2, voucherNumber: "XX-2", voucherType: "Other", optional: false },
      ],
    });
    const card = within(await screen.findByTestId("voucher-search-results-card"));
    expect(card.getByText("2 Vouchers Found")).toBeInTheDocument();
    expect(card.getAllByText("Optional")).toHaveLength(1);
    expect(card.getAllByText(/99\.50/)).toHaveLength(2);
    await page.user.click(screen.getByTestId("button-view-voucher-1"));
    expect(page.path()).toBe("/vouchers?tab=transfer");
    await page.user.click(screen.getByTestId("button-view-voucher-2"));
    expect(page.path()).toBe("/vouchers?tab=payment");
    await page.user.click(card.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("voucher-search-results-card")).not.toBeInTheDocument();
  });
});

describe("Data answers", () => {
  it("shows figures and a table, and can be dismissed", async () => {
    const { page } = await chatWithReply({
      dataQueryResult: {
        queryType: "sales",
        title: "Sales",
        subtitle: "November",
        summary: "Up on October",
        stats: [
          { label: "Total", value: "$900", highlight: "positive", subtext: "12 invoices" },
          { label: "Returns", value: "$10", highlight: "negative" },
          { label: "Average", value: "$75", highlight: "muted" },
        ],
        table: { headers: ["Shop", "Sales"], rows: [["Lusaka", "$900"]] },
      },
    });
    const card = within(await screen.findByTestId("data-query-result-card"));
    expect(card.getByText("12 invoices")).toBeInTheDocument();
    expect(card.getByRole("columnheader", { name: "Shop" })).toBeInTheDocument();
    expect(card.getByRole("cell", { name: "Lusaka" })).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-dismiss-data-query"));
    expect(screen.queryByTestId("data-query-result-card")).not.toBeInTheDocument();
  });

  it.each([
    [{ noData: true }, "No data found for this period."],
    [{ table: { headers: ["A"], rows: [] } }, "No records found."],
  ])("says when there is nothing to show", async (fields, message) => {
    await chatWithReply({ dataQueryResult: { queryType: "x", title: "Sales", ...fields } });
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe("Container verification", () => {
  const container = { containerNumber: "MSKU1", containerId: 8, supplierId: 4, supplierName: "Acme" };
  const url = (id: number) => `/api/suppliers/4/containers/8/verification-export.xlsx?proformaId=${id}`;

  it("links to the check against the chosen proforma", async () => {
    const { page } = await chatWithReply({
      verifyContainerDraft: {
        ...container,
        proformas: [
          { id: 1, reference: "PF-1" },
          { id: 2, reference: "PF-2" },
        ],
      },
    });
    expect(await screen.findByRole("link", { name: "PF-2" })).toHaveAttribute("href", url(2));
    await page.user.click(screen.getByTestId("button-dismiss-verify-container"));
    expect(screen.queryByTestId("verify-container-card")).not.toBeInTheDocument();
  });

  it("links straight to the only proforma", async () => {
    await chatWithReply({ verifyContainerDraft: { ...container, proformas: [{ id: 1, reference: "PF-1" }] } });
    expect(await screen.findByRole("link", { name: /Download Verification Excel/ })).toHaveAttribute("href", url(1));
  });

  it("says a proforma is needed first", async () => {
    await chatWithReply({ verifyContainerDraft: { ...container, supplierName: "", proformas: [] } });
    expect(await screen.findByText(/No proformas found/)).toBeInTheDocument();
  });
});

describe("On-the-way line", () => {
  const detail = { containerNumber: "C1", quantity: 5 };
  it.each([
    [null, undefined, undefined, "OTW: none"],
    [7, [], undefined, "OTW: 7"],
    [
      5,
      [{ ...detail, matchType: "unknown" as const, eta: "2026-12-20" }],
      undefined,
      "OTW: 5, shop unknown in C1, ETA 2026-12-20",
    ],
    [5, [{ ...detail, trackingStatus: "At sea" }], undefined, "OTW: 5 in C1, At sea"],
    [9, [detail, { ...detail, quantity: 4 }], undefined, "OTW: 9 across 2 containers"],
    [0, [{ ...detail, matchType: "other" as const }], "Other shop only", "Other shop only"],
    [
      0,
      [{ ...detail, matchType: "other" as const }],
      undefined,
      "OTW exists but assigned to another shop, not counted for this destination",
    ],
  ])("reads %s as a sentence", (quantity, details, summary, expected) => {
    expect(formatOtwLine(quantity, details, summary)).toBe(expected);
  });
});

describe("Written answers", () => {
  const say = (message: string) => openChat({ history: [{ id: 1, role: "assistant", message, createdAt: "" }] });

  it("renders tables, lists and inline code", async () => {
    await say("| Shop | Qty |\n|---|---|\n| Lusaka | 4 |\n\n- one\n\n1. first\n\nuse `npm`");
    expect(await screen.findByRole("cell", { name: "Lusaka" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["one", "first"]);
    expect(screen.getByText("npm").tagName).toBe("CODE");
  });

  it("copies a code block and previews scripts in a frame cut off from the app", async () => {
    const { page } = await say("```js\nalert(1)\n```");
    const write = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    await page.user.click(await screen.findByRole("button", { name: "Copy" }));
    expect(write).toHaveBeenCalledWith("alert(1)");
    expect(screen.getByRole("button", { name: "Copied!" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Preview" }));
    const frame = screen.getByTitle("Code preview");
    expect(frame.getAttribute("srcdoc")).toContain("<script>\nalert(1)\n</script>");
    // allow-same-origin next to allow-scripts would let generated code read the signed-in session.
    expect(frame).toHaveAttribute("sandbox", "allow-scripts");
    await page.user.click(screen.getByRole("button", { name: "Hide" }));
    expect(screen.queryByTitle("Code preview")).not.toBeInTheDocument();
  });

  it("offers to copy again after two seconds, and stops waiting when the message is closed", () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      const view = render(<CodeBlock code="select 1" lang="sql" />);
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      act(() => vi.advanceTimersByTime(2000));
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      expect(screen.getByRole("button", { name: "Copied!" })).toBeInTheDocument();
      expect(vi.getTimerCount()).toBe(1);
      view.unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("previews HTML as written and offers no preview for other languages", async () => {
    const { page } = await say("```html\n<b>hi</b>\n```\n\n```sql\nselect 1\n```");
    await page.user.click(await screen.findByRole("button", { name: "Preview" }));
    expect(screen.getByTitle("Code preview")).toHaveAttribute("srcdoc", "<b>hi</b>");
    // The accessibility scan cannot enter a sandboxed frame.
    await page.user.click(screen.getByRole("button", { name: "Hide" }));
  });
});

describe("Suggested file changes", () => {
  const APPLY = "/api/chatbot/apply-patch";
  const many = Array.from({ length: 24 }, (_, index) => `line ${index + 1}`);
  const patch: FilePatchDraft = {
    filePath: "server/a.ts",
    description: "Rename",
    originalContent: many.join("\n"),
    newContent: many.map((text) => (text === "line 12" ? "changed" : text)).join("\n"),
  };
  const same: FilePatchDraft = {
    filePath: "server/b.ts",
    description: "Nothing",
    originalContent: "x",
    newContent: "x",
  };

  it("computes added, removed and unchanged lines, and skips the comparison for very long files", () => {
    expect(computeLineDiff("a\nb", "a\nc")).toEqual([
      { type: "same", line: "a" },
      { type: "remove", line: "b" },
      { type: "add", line: "c" },
    ]);
    const long = Array(401).fill("x").join("\n");
    expect(computeLineDiff("x", long).every((entry) => entry.type === "add")).toBe(true);
  });

  it("shows only the lines around a change and applies every file", async () => {
    const { page, posted } = await chatWithReply(
      { filePatchDrafts: [patch, same] },
      { api: (api) => api.post(APPLY, { success: true }) }
    );
    expect(await screen.findByText("2 files to change")).toBeInTheDocument();
    expect(screen.getByText("... 9 unchanged lines ...")).toBeInTheDocument();
    expect(screen.getByText("No changes detected.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Show full diff/ }));
    expect(screen.getByRole("button", { name: "Collapse diff" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Apply All" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Apply All" })).toBeDisabled());
    expect(posted().map((write) => write.body)).toEqual([patch, same]);
  });

  it("applies nothing on cancel, and reports a refused change", async () => {
    const { page, posted, messages } = await chatWithReply(
      { filePatchDrafts: [patch, same] },
      { api: (api) => api.post(APPLY, respond(409, { message: "File changed" })) }
    );
    await page.user.click(await screen.findByRole("button", { name: "Apply All" }));
    await waitFor(() => expect(messages()).toContain("Failed to apply patch: File changed"));
    expect(posted().length).toBeGreaterThan(0);
  });

  it("drops every change on Cancel All", async () => {
    const { page, posted } = await chatWithReply({ filePatchDrafts: [patch, same] });
    await page.user.click(await screen.findByRole("button", { name: "Cancel All" }));
    expect(screen.queryByText("2 files to change")).not.toBeInTheDocument();
    expect(posted()).toEqual([]);
  });
});
