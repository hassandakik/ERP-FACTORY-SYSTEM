/** Containers OTW: importing tracking from Excel, undoing it, sending and printing. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../pageHarness";
import { LIST, list, openedRow, openOtw, row } from "./otwPage";

const IMPORT = "/api/git/containers/import-excel";
const file = () => new File(["x"], "tracking.xlsx");
const result = { updated: 2, skipped: 1, notFound: 3, errors: ["Row 4: bad date"], importId: "imp-1" };

async function importFile(page: RenderedPage) {
  await openedRow(1);
  await page.user.upload(screen.getByLabelText("Import Tracking Excel"), file());
}
const act = async (page: RenderedPage, name: string) => {
  await openedRow(1);
  await page.user.click(screen.getByRole("button", { name: "Actions" }));
  await page.user.click(await screen.findByRole("menuitem", { name }));
};

describe("importing tracking", () => {
  it("shows the result and takes it back", async () => {
    const page = openOtw([row(1)], {
      api: (api) => {
        api.post(IMPORT, result);
        api.post(`${IMPORT}/undo`, { reverted: 2 });
      },
    });
    await importFile(page);
    expect(await screen.findByText("Import Result: 2 updated, 1 skipped, 3 not found.")).toBeInTheDocument();
    expect(screen.getByText("Errors: Row 4: bad date")).toBeInTheDocument();
    expect(page.sent("POST", IMPORT)).toHaveLength(1);
    await page.user.click(screen.getByRole("button", { name: "Undo Import" }));
    await waitFor(() => expect(page.sent("POST", `${IMPORT}/undo`)).toEqual([{ importId: "imp-1" }]));
    expect(await screen.findByText("Undo complete — 2 containers reverted")).toBeInTheDocument();
    expect(screen.queryByText(/^Import Result/)).toBeNull();
  });

  it("explains a refused file and a refused undo", async () => {
    const page = openOtw([row(1)], {
      api: (api) => {
        api.post(IMPORT, respond(400, { message: "No container column" }));
        api.post(`${IMPORT}/undo`, respond(404, { message: "Undo data not found" }));
      },
    });
    await importFile(page);
    expect(await screen.findByText("No container column")).toBeInTheDocument();
    page.api.post(IMPORT, { ...result, updated: 1, errors: [] });
    await page.user.upload(screen.getByLabelText("Import Tracking Excel"), file());
    await page.user.click(await screen.findByRole("button", { name: "Undo Import" }));
    expect(await screen.findByText("Undo failed")).toBeInTheDocument();
    await page.user.click(within(screen.getByTestId("banner-import-result")).getByRole("button", { name: "Close" }));
    expect(screen.queryByText(/^Import Result/)).toBeNull();
  });

  it("uses the Supplier Partner routes in a partner company", async () => {
    const page = openOtw([row(-1)], {
      company: { companyType: "supplier_partner" },
      api: (api) => api.post("/api/git/sp-containers/import-excel", result),
    });
    await openedRow(-1);
    await page.user.upload(screen.getByLabelText("Import Tracking Excel"), file());
    expect(await screen.findByText(/^Import Result/)).toBeInTheDocument();
    expect(page.sent("POST", "/api/git/sp-containers/import-excel")).toHaveLength(1);
  });
});

describe("sending and printing", () => {
  it("sends the report and says when that failed", async () => {
    const page = openOtw();
    await act(page, "Send to WhatsApp Group");
    expect(await screen.findByText("Container report sent to WhatsApp group.")).toBeInTheDocument();
    expect(page.sent("POST", "/api/git/send-containers-whatsapp")).toEqual([{}]);
    page.api.post("/api/git/send-containers-whatsapp", respond(400, { message: "No group" }));
    await act(page, "Send to WhatsApp Group");
    expect(await screen.findByText("Failed to send")).toBeInTheDocument();
  });

  it("prints, and leaves a viewer only that", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    const page = openOtw([row(1)], { role: "View Only" });
    await openedRow(1);
    await page.user.click(screen.getByRole("button", { name: "Actions" }));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Export PDF / Print"]);
    await page.user.click(screen.getByRole("menuitem"));
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });
});

describe("loading", () => {
  it("says there is nothing, and retries a failed load", async () => {
    const page = openOtw([], { api: (api) => api.get(LIST, respond(403, { message: "No access" })) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 15000 });
    page.api.get(LIST, list([]));
    await page.user.click(retry);
    expect(await screen.findByText("No active containers found matching filters.")).toBeInTheDocument();
  }, 30000);

  it("starts again when the server forgot the list half way", async () => {
    let expired = false;
    openOtw([], {
      api: (api) =>
        api.get(LIST, ({ query }) => {
          if (!query.get("cursor")) return list([row(1)], { total: 2, hasMore: true, nextCursor: "next" });
          if (expired) return list([row(2)], { total: 2 });
          expired = true;
          return respond(409, { message: "Expired", code: "GIT_CONTINUOUS_SNAPSHOT_EXPIRED" });
        }),
    });
    expect(await openedRow(2)).toBeInTheDocument();
    expect(screen.queryByText("Failed to load containers")).toBeNull();
  });

  it("sends a role without tracking home", async () => {
    const page = openOtw([row(1)], { role: "POS Only" });
    await waitFor(() => expect(page.path()).toBe("/"));
    expect(page.api.callsTo("GET", LIST)).toEqual([]);
  });

  it("opens inside the tracking hub without its own title", async () => {
    openOtw([row(1)], { embedded: true });
    await openedRow(1);
    expect(screen.queryByText("Active container logistics and tracking")).toBeNull();
  });
});
