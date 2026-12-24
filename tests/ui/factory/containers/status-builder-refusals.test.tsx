/**
 * Factory Sheets (status builder): remembered hidden columns, including damaged
 * ones; what an import refusal says; copying a linked value; and the changes a
 * view-only role is refused before anything is sent.
 */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useFactoryStatusBuilderState } from "@/pages/factory/dailyproductionreport/useFactoryStatusBuilderState";
import { renderPage } from "../../pageHarness";
import { openStatusBuilder, SHEETS, STOCK, SUMMARY } from "./statusBuilderFixtures";

const HIDDEN = "factory-status-builder:hidden-columns:v1";
const DENIED = "Your role can view existing records but cannot change, delete, approve or reverse them.";
const remember = (value: string) => window.localStorage.setItem(HIDDEN, value);
const remembered = () => JSON.parse(window.localStorage.getItem(HIDDEN) ?? "null");

function Changes() {
  const state = useFactoryStatusBuilderState();
  return (
    <>
      <p>{state.localSheets.length} pages</p>
      <p>{state.pendingDelete ? "Confirm delete" : "Nothing to confirm"}</p>
      <button onClick={() => state.saveMutation.mutate(state.localSheets)}>Save</button>
      <button onClick={() => state.deleteMutation.mutate(1)}>Delete</button>
      <button onClick={() => state.importMutation.mutate(new File(["PK"], "sheets.xlsx"))}>Import</button>
      <button onClick={() => state.deleteTab(9)}>Delete missing page</button>
    </>
  );
}

describe("Factory Sheets hidden columns", () => {
  it("hides the remembered columns of a page, and shows one again on request", async () => {
    const page = openStatusBuilder({ api: () => remember(JSON.stringify({ sheet_1: ["c_close"], sheet_2: [7] })) });
    await screen.findByTestId("sb-grid-table");
    expect(screen.getByTestId("sb-input-col-header-0")).toBeInTheDocument();
    const closing = () => screen.getByTestId("sb-input-col-header-1").closest("th");
    expect(closing()).toHaveClass("hidden");
    // The hidden column still counts in the total of the row.
    expect(screen.getByTestId("sb-total-cell-0-3")).toHaveTextContent("160");
    // The unreadable entry of the other page is dropped.
    expect(remembered()).toEqual({ sheet_1: ["c_close"] });

    await page.user.click(screen.getByRole("button", { name: "Choose visible columns" }));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Closing" }));
    await waitFor(() => expect(remembered()).toEqual({ sheet_1: [] }));
    expect(closing()).not.toHaveClass("hidden");
    expect(page.writes()).toEqual([]);
  });

  it.each(["[]", "null", "{broken"])("shows every column when what was remembered is %s", async (stored) => {
    openStatusBuilder({ api: () => remember(stored) });
    await screen.findByTestId("sb-grid-table");
    for (const index of [0, 1, 2, 3]) {
      expect(screen.getByTestId(`sb-input-col-header-${index}`)).toBeInTheDocument();
    }
  });
});

describe("Factory Sheets refusals", () => {
  it.each([
    ["the text of the reply", "Upload is too large", "Upload is too large"],
    ["a reply without a message", '{"code":"TOO_LARGE"}', '{"code":"TOO_LARGE"}'],
  ])("shows %s when an import is refused", async (_case, reply, shown) => {
    const page = openStatusBuilder({
      api: (api) => api.post(`${SHEETS}/import`, () => new Response(reply, { status: 413 })),
    });
    await page.user.upload(await screen.findByLabelText("Import Excel"), new File(["PK"], "sheets.xlsx"));
    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Stock", "Summary"]);
  });

  it("keeps the number of a working link when it is copied as a manual value", async () => {
    const page = openStatusBuilder();
    await page.user.click(await screen.findByRole("tab", { name: "Summary" }));
    await page.user.click(await screen.findByTestId("sb-button-cell-menu-0-0"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Copy value as manual" }));
    expect(screen.getByRole("textbox", { name: "Opening bales Value" })).toHaveValue("100");
  });

  it.each(["Save", "Delete", "Import"])("refuses %s to a view-only role before sending anything", async (action) => {
    const page = renderPage(<Changes />, {
      appMode: "factory",
      role: "View Only",
      axe: { disableRules: ["region", "landmark-one-main", "page-has-heading-one"], reason: "probe of the hook" },
      api: (api) => api.get(SHEETS, [STOCK, SUMMARY]),
    });
    expect(await screen.findByText("2 pages")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: action }));
    expect(await screen.findByText(DENIED)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Delete missing page" }));
    expect(screen.getByText("Nothing to confirm")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
