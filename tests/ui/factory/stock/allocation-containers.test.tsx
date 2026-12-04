/**
 * Stock Allocation V5 container actions on a proforma: add containers, link an
 * existing loading container, cancel a draft / loading container and restore a
 * cancelled one — each with the exact request, or none when the input is invalid.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { expand, openAllocation } from "./allocationFixtures";

const ADD_URL = "/api/factory/v5/proforma/100/add-containers";

/** The count field never empties (it falls back to 1), so replace its whole value. */
async function setCount(page: RenderedPage, value: string) {
  const input = screen.getByRole("spinbutton", { name: "Number to add" });
  await page.user.type(input, value, { initialSelectionStart: 0, initialSelectionEnd: 2 });
}

describe("Stock allocation containers", () => {
  it("adds the named containers to the proforma", async () => {
    const page = openAllocation({ api: (api) => api.post(ADD_URL, { ok: true }) });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-add-containers-100"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/3 existing containers/)).toBeInTheDocument();
    expect(dialog.getByTestId("input-v5-ct-name-0")).toHaveValue("Container 4");

    await setCount(page, "3");
    expect(dialog.getByTestId("input-v5-ct-name-2")).toHaveValue("Container 6");
    expect(dialog.getByTestId("button-v5-ct-submit")).toHaveTextContent("Add 3 Containers");
    await setCount(page, "2");
    expect(dialog.queryByTestId("input-v5-ct-name-2")).not.toBeInTheDocument();
    await page.user.clear(dialog.getByTestId("input-v5-ct-name-1"));
    await page.user.type(dialog.getByTestId("input-v5-ct-name-1"), "  MSKU 77 ");
    await page.user.click(dialog.getByTestId("button-v5-ct-submit"));

    await waitFor(() => expect(page.sent("POST", ADD_URL)).toEqual([{ containerNames: ["Container 4", "MSKU 77"] }]));
    expect(await screen.findByText("Added 2 containers.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("refuses empty or duplicate container names without sending anything", async () => {
    const page = openAllocation();
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-add-containers-100"));
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.clear(dialog.getByTestId("input-v5-ct-name-0"));
    await page.user.click(dialog.getByTestId("button-v5-ct-submit"));
    expect(await screen.findByText("Container names must not be empty.")).toBeInTheDocument();

    await page.user.type(dialog.getByTestId("input-v5-ct-name-0"), "CT-9");
    await setCount(page, "2");
    await page.user.clear(dialog.getByTestId("input-v5-ct-name-1"));
    await page.user.type(dialog.getByTestId("input-v5-ct-name-1"), "CT-9");
    expect(dialog.getAllByText("duplicate")).toHaveLength(2);
    await page.user.click(dialog.getByTestId("button-v5-ct-submit"));
    expect(await screen.findByText("Container names must be unique.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.click(dialog.getByTestId("button-v5-ct-cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("reports a failed add", async () => {
    const page = openAllocation({ api: (api) => api.post(ADD_URL, respond(409, { message: "Proforma closed" })) });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-add-containers-100"));
    await page.user.click(await screen.findByTestId("button-v5-ct-submit"));
    expect(await screen.findByText("Error adding containers")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("links the selected unlinked loading containers of the same customer", async () => {
    const page = openAllocation({
      api: (api) => {
        api.get("/api/factory/v5/unlinked-loading-orders", {
          orders: [
            {
              id: 71,
              containerNumber: "TGHU 1",
              status: "LOADING",
              customerId: 5,
              customerName: "Acme Traders",
              createdAt: "2026-11-02T10:00:00Z",
              loadedBaleCount: 14,
            },
            {
              id: 72,
              containerNumber: "TGHU 2",
              status: "LOADING",
              customerId: null,
              customerName: "Walk-in",
              createdAt: "2026-11-03T10:00:00Z",
              loadedBaleCount: 3,
            },
            {
              id: 73,
              containerNumber: "TGHU 3",
              status: "LOADING",
              customerId: 9,
              customerName: "Other Co",
              createdAt: "2026-11-04T10:00:00Z",
              loadedBaleCount: 8,
            },
          ],
        });
        api.patch("/api/factory/customer-orders/:id/link-proforma", { ok: true });
      },
    });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-link-container-100"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByTestId("row-unlinked-order-71")).toHaveTextContent("TGHU 1Acme Traders14bales");
    expect(dialog.getByTestId("row-unlinked-order-73")).toHaveTextContent("Customer mismatch — cannot link");
    expect(dialog.getByTestId("button-v5-link-submit")).toBeDisabled();

    await page.user.click(dialog.getByTestId("row-unlinked-order-73"));
    await page.user.click(dialog.getByTestId("row-unlinked-order-71"));
    await page.user.click(dialog.getByTestId("row-unlinked-order-72"));
    await page.user.click(dialog.getByTestId("row-unlinked-order-72"));
    await page.user.click(dialog.getByTestId("row-unlinked-order-72"));
    expect(dialog.getByTestId("button-v5-link-submit")).toHaveTextContent("Link 2 Containers");
    await page.user.click(dialog.getByTestId("button-v5-link-submit"));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([
      { method: "PATCH", path: "/api/factory/customer-orders/71/link-proforma", body: { proformaId: 100 } },
      { method: "PATCH", path: "/api/factory/customer-orders/72/link-proforma", body: { proformaId: 100 } },
    ]);
    expect(await screen.findByText("Linked 2 containers to proforma.")).toBeInTheDocument();
  });

  it("shows when there is nothing to link or the list fails", async () => {
    let fail = false;
    const page = openAllocation({
      api: (api) =>
        api.get("/api/factory/v5/unlinked-loading-orders", () =>
          fail ? respond(500, { message: "down" }) : { orders: [] }
        ),
    });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-link-container-100"));
    expect(await screen.findByText("No unlinked LOADING containers found.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-v5-link-cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
    fail = true;
    await page.user.click(table.getByTestId("button-v5-link-container-100"));
    await page.user.click(await screen.findByTestId("button-v5-link-cancel"));
  });

  it.each([
    ["DRAFT", 501, "Cancel Container?"],
    ["LOADING", 502, "Cancel Loading Container?"],
  ])("cancels a %s container after confirmation", async (_status, orderId, title) => {
    const page = openAllocation({ api: (api) => api.post("/api/factory/customer-orders/:id/cancel", { ok: true }) });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId(`button-v5-cancel-container-${orderId}`));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText(title)).toBeInTheDocument();
    await page.user.click(dialog.getByTestId("button-v5-cancel-ct-confirm"));
    await waitFor(() => expect(page.sent("POST", `/api/factory/customer-orders/${orderId}/cancel`)).toEqual([{}]));
    expect(await screen.findByText("Container cancelled.")).toBeInTheDocument();
  });

  it("keeps the container when the cancel is dismissed or refused", async () => {
    const page = openAllocation({
      api: (api) => api.post("/api/factory/customer-orders/:id/cancel", respond(403, { message: "Not allowed" })),
    });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-cancel-container-501"));
    await page.user.click(await screen.findByTestId("button-v5-cancel-ct-dismiss"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);

    await page.user.click(table.getByTestId("button-v5-cancel-container-501"));
    await page.user.click(await screen.findByTestId("button-v5-cancel-ct-confirm"));
    expect(await screen.findByText("Cancel failed")).toBeInTheDocument();
  });

  it("restores a recently cancelled container", async () => {
    const page = openAllocation({
      api: (api) => {
        api.get("/api/factory/v5/recently-cancelled-containers", {
          orders: [
            {
              id: 81,
              containerNumber: "OLD-1",
              customerName: "Acme Traders",
              cancelledAt: "2026-11-20T00:00:00Z",
              wasLoading: true,
              proformaId: 100,
              proformaName: "PF Alpha",
            },
            {
              id: 82,
              containerNumber: "OLD-2",
              customerName: "Beta",
              cancelledAt: "2026-11-21T00:00:00Z",
              wasLoading: false,
              proformaId: null,
              proformaName: null,
            },
          ],
        });
        api.post("/api/factory/v5/containers/:id/restore", ({ params }) => ({
          restoredTo: params.id === "81" ? "LOADING" : "DRAFT",
        }));
      },
    });
    await page.user.click(await screen.findByTestId("button-v5-restore-cancelled"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByTestId("row-cancelled-container-81")).toHaveTextContent(
      /OLD-1Was LoadingAcme Traders · PF AlphaCancelled/
    );
    expect(dialog.getByTestId("row-cancelled-container-82")).toHaveTextContent(/OLD-2Was DraftBetaCancelled/);
    await page.user.click(dialog.getByTestId("button-restore-container-81"));
    expect(await screen.findByText("Container restored to Loading.")).toBeInTheDocument();
    await page.user.click(dialog.getByTestId("button-restore-container-82"));
    expect(await screen.findByText("Container restored to Draft.")).toBeInTheDocument();
    expect(page.writes().map((write) => [write.path, write.body])).toEqual([
      ["/api/factory/v5/containers/81/restore", {}],
      ["/api/factory/v5/containers/82/restore", {}],
    ]);
    await page.user.click(dialog.getByTestId("button-restore-dialog-close"));
  });

  it("shows an empty cancelled-container list", async () => {
    const page = openAllocation({
      api: (api) => api.get("/api/factory/v5/recently-cancelled-containers", { orders: [] }),
    });
    await page.user.click(await screen.findByTestId("button-v5-restore-cancelled"));
    expect(await screen.findByText("No recently cancelled containers found (last 30 days).")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-restore-dialog-close"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });

  it("shows a failed cancelled-container list", async () => {
    const page = openAllocation({
      api: (api) => api.get("/api/factory/v5/recently-cancelled-containers", respond(500, { message: "down" })),
    });
    await page.user.click(await screen.findByTestId("button-v5-restore-cancelled"));
    expect(await screen.findByText("Failed to load cancelled containers.")).toBeInTheDocument();
  });

  it("reports a refused restore", async () => {
    const page = openAllocation({
      api: (api) => {
        api.get("/api/factory/v5/recently-cancelled-containers", {
          orders: [
            {
              id: 81,
              containerNumber: "OLD-1",
              customerName: "A",
              cancelledAt: "2026-11-20T00:00:00Z",
              wasLoading: false,
              proformaId: null,
              proformaName: null,
            },
          ],
        });
        api.post("/api/factory/v5/containers/:id/restore", respond(409, { message: "Too old" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-v5-restore-cancelled"));
    await page.user.click(await screen.findByTestId("button-restore-container-81"));
    expect(await screen.findByText("Restore failed")).toBeInTheDocument();
  });
});
