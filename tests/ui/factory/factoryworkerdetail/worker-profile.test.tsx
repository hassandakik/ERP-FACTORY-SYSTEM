/** Worker page: who the worker is, photo, documents, bales, attendance, and ending or restarting the contract. */
import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { getInitials, fmtNum } from "@/pages/factory/factoryworkerdetail/utils";
import { respond } from "../../pageHarness";
import { fileInput, pickOption, rowCells } from "../pickers";
import { click, openWorker, worker, WORKER } from "./workerWorld";

afterEach(() => vi.restoreAllMocks());

describe("profile", () => {
  it("shows the worker, production figures and every recorded detail", async () => {
    openWorker();
    expect(await screen.findByTestId("text-worker-name")).toHaveTextContent("Amina Diallo");
    expect(screen.getByTestId("text-worker-avatar")).toHaveTextContent("AD");
    expect(screen.getByTestId("text-worker-position")).toHaveTextContent("Sorter");
    expect(screen.getByText(/^Joined /)).toBeVisible();
    expect(await screen.findByTestId("text-stat-bales")).toHaveTextContent("41");
    expect(screen.getByTestId("text-stat-kg")).toHaveTextContent("2050.3");
    expect(screen.getByTestId("text-stat-paid")).toHaveTextContent("$270.00");
    expect(await screen.findByTestId("text-detail-children")).toHaveTextContent("2");
    expect(screen.getByTestId("text-detail-father")).toHaveTextContent("—");
    expect(screen.getByTestId("text-detail-base-salary")).toHaveTextContent("$300.00");
    expect(screen.getByTestId("text-worker-notes")).toHaveTextContent("Trained on wipers");
  });

  it("goes back to the workers list, also from a worker that does not exist", async () => {
    const page = openWorker(undefined, {
      api: (api) => api.get(WORKER, respond(404, { message: "Worker not found" })),
    });
    expect(await screen.findByText("Worker not found")).toBeVisible();
    await click(page, "button-back-error");
    expect(page.path()).toBe("/factory/payroll-hub?section=workers");
  });

  it("refuses an address without a worker number", async () => {
    openWorker(undefined, { route: "/factory/workers/abc" });
    expect(await screen.findByText("Invalid worker ID")).toBeVisible();
  });

  it("replaces the photo, and says why a photo was refused", async () => {
    const page = openWorker(undefined, { api: (api) => api.post(`${WORKER}/photo`, { photoUrl: "/files/new.png" }) });
    const photo = new File(["x"], "amina.png", { type: "image/png" });
    await click(page, "button-upload-photo");
    await page.user.upload(fileInput("input-photo-upload"), photo);
    expect(await screen.findByText("Photo updated")).toBeInTheDocument();
    const body = page.sent("POST", `${WORKER}/photo`)[0];
    expect(body).toBeInstanceOf(FormData);
    expect(body instanceof FormData && body.get("photo")).toMatchObject({ name: "amina.png" });
    page.api.post(`${WORKER}/photo`, respond(413, { message: "The photo is too large" }));
    await page.user.upload(fileInput("input-photo-upload"), photo);
    expect(await screen.findByText("The photo is too large")).toBeInTheDocument();
  });

  it("shows no way to change the worker to a role that only looks", async () => {
    openWorker("documents", { role: "View Only", api: (api) => api.get(`${WORKER}/documents`, documents) });
    expect(await screen.findByTestId("button-view-doc-1")).toBeVisible();
    for (const id of ["button-upload-photo", "button-end-contract", "input-doc-upload", "button-delete-doc-1"])
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });

  it("hides switched-off tabs, and says when none is left", async () => {
    const page = openWorker("bales", {
      api: (api) => api.get("/api/factory/settings", { workerDetailTabBalesEnabled: false }),
    });
    expect(await screen.findByTestId("tab-statement")).toBeVisible();
    await waitFor(() => expect(screen.queryByTestId("tab-bales")).not.toBeInTheDocument());
    page.unmount();
    openWorker(undefined, { factoryAccess: { hasFactoryAccess: false } });
    expect(await screen.findByText("No Worker Profile tabs are available for this user.")).toBeVisible();
  });
});

describe("contract", () => {
  const SETTLE = `${WORKER}/settle-and-end`;
  const settled = {
    earned: "150.00",
    paid: "20.00",
    advances: "30.00",
    balance: "100.00",
    effectiveStart: "2026-02-10",
  };

  it("previews the settlement, then pays it from a cash account", async () => {
    const page = openWorker(undefined, { api: (api) => api.post(SETTLE, { ...settled, dryRun: true }) });
    await click(page, "button-end-contract");
    expect(await screen.findByRole("dialog", { name: "End Contract — Amina Diallo" })).toBeVisible();
    expect(screen.getByTestId("input-end-start")).toHaveValue("2026-02-10");
    await click(page, "button-calculate");
    expect(await screen.findByTestId("text-balance")).toHaveTextContent("$100.00");
    expect(screen.getByTestId("text-advances")).toHaveTextContent("$30.00");
    expect(screen.getByTestId("button-pay-now")).toBeDisabled();
    await pickOption(page, "select-cash-account", "Main cash");
    await click(page, "button-pay-now");
    expect(await screen.findByText("Paid $100.00")).toBeInTheDocument();
    const period = { companyId: 1, startDate: "2026-02-10", endDate: "2026-06-15" };
    expect(page.sent("POST", SETTLE)).toEqual([
      { ...period, dryRun: true },
      { ...period, payNow: true, cashAccountId: "4" },
    ]);
    await waitFor(() => expect(screen.queryByTestId("dialog-end-contract")).not.toBeInTheDocument());
  });

  it("keeps the balance for later, and keeps the dialog when the server refuses", async () => {
    const page = openWorker(undefined, { api: (api) => api.post(SETTLE, settled) });
    await click(page, "button-end-contract");
    await click(page, "button-calculate");
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.click(await dialog.findByRole("button", { name: "Back" }));
    await click(page, "button-calculate");
    page.api.post(SETTLE, respond(409, { message: "A payroll already covers these days" }));
    await click(page, "button-pay-later");
    expect(await screen.findByText("Settlement failed")).toBeInTheDocument();
    expect(screen.getByText("A payroll already covers these days")).toBeInTheDocument();
    page.api.post(SETTLE, settled);
    await click(page, "button-pay-later");
    expect(await screen.findByText("Balance recorded as pending")).toBeInTheDocument();
    expect(page.sent("POST", SETTLE).at(-1)).toMatchObject({ payNow: false });
  });

  it("ends a settled contract without a payment choice", async () => {
    const page = openWorker(undefined, { api: (api) => api.post(SETTLE, { ...settled, balance: "0.00" }) });
    await click(page, "button-end-contract");
    await click(page, "button-calculate");
    expect(await screen.findByTestId("button-end-confirm")).toBeVisible();
    expect(screen.queryByTestId("select-cash-account")).not.toBeInTheDocument();
    await click(page, "button-end-confirm");
    expect(await screen.findByText("Contract ended")).toBeInTheDocument();
  });

  it("ends the contract without a settlement", async () => {
    const page = openWorker(undefined, { api: (api) => api.post(SETTLE, respond(500, { message: "Try again" })) });
    await click(page, "button-end-contract");
    await click(page, "button-calculate");
    expect(await screen.findByText("Preview failed")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Period Start"), { target: { value: "2026-05-01" } });
    fireEvent.change(screen.getByLabelText("Period End"), { target: { value: "2026-06-10" } });
    await click(page, "button-skip-end-contract");
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    page.api.post(SETTLE, { success: true });
    await click(page, "button-skip-end-contract");
    expect(await screen.findByText(/^Worker deactivated/)).toBeInTheDocument();
    expect(page.sent("POST", SETTLE).at(-1)).toEqual({ companyId: 1, endDate: "2026-06-10", skipSettlement: true });
  });

  it("sends nothing while the computer is offline", async () => {
    const page = openWorker();
    await click(page, "button-end-contract");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await click(page, "button-calculate");
    await click(page, "button-skip-end-contract");
    expect((await screen.findAllByText("Not available offline")).length).toBeGreaterThan(0);
    expect(page.writes()).toEqual([]);
  });

  it("takes a former worker back", async () => {
    const page = openWorker(undefined, {
      api: (api) => {
        api.get(WORKER, { ...worker, active: false });
        api.post(`${WORKER}/reactivate`, respond(500, { message: "Try again" }));
      },
    });
    await click(page, "button-reactivate-worker");
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    page.api.post(`${WORKER}/reactivate`, worker);
    await click(page, "button-reactivate-worker");
    expect(await screen.findByText("Amina Diallo is now active again.")).toBeInTheDocument();
  });
});

const documents = [
  {
    id: 1,
    workerId: 7,
    originalName: "id.png",
    fileUrl: "/files/id.png",
    fileType: "image/png",
    fileSize: 2048,
    uploadedAt: "2026-03-01T08:00:00Z",
  },
  {
    id: 2,
    workerId: 7,
    originalName: "contract.pdf",
    fileUrl: "/files/contract.pdf",
    fileType: "application/pdf",
    fileSize: null,
    uploadedAt: "2026-03-01T08:00:00Z",
  },
];

describe("documents", () => {
  const PATH = `${WORKER}/documents`;

  it("shows a picture here, opens other files, and downloads both", async () => {
    const downloaded: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloaded.push(this.download);
    });
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openWorker("documents", { api: (api) => api.get(PATH, documents) });
    await click(page, "button-view-doc-2");
    expect(opened).toHaveBeenCalledWith("/files/contract.pdf", "_blank");
    await click(page, "button-download-doc-2");
    await click(page, "button-view-doc-1");
    expect(await screen.findByTestId("img-doc-preview")).toHaveAttribute("src", "/files/id.png");
    await click(page, "button-download-viewing-doc");
    expect(downloaded).toEqual(["contract.pdf", "id.png"]);
    await click(page, "button-close-doc-viewer");
    await waitFor(() => expect(screen.queryByTestId("img-doc-preview")).not.toBeInTheDocument());
  });

  it("uploads a document, and says why one was refused", async () => {
    const page = openWorker("documents", { api: (api) => api.get(PATH, []).post(PATH, documents[1]) });
    expect(await screen.findByText("No documents uploaded yet")).toBeVisible();
    const file = new File(["%PDF"], "contract.pdf", { type: "application/pdf" });
    await click(page, "button-upload-doc");
    await page.user.upload(fileInput("input-doc-upload"), file);
    expect(await screen.findByText("Document uploaded")).toBeInTheDocument();
    page.api.post(PATH, respond(400, { message: "This file type is not allowed" }));
    await page.user.upload(fileInput("input-doc-upload"), file);
    expect(await screen.findByText("This file type is not allowed")).toBeInTheDocument();
  });

  it("deletes a document after confirmation", async () => {
    const page = openWorker("documents", {
      api: (api) => api.get(PATH, documents).delete(`${PATH}/:id`, respond(500, { message: "The file is in use" })),
    });
    await click(page, "button-delete-doc-1");
    await page.user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await click(page, "button-delete-doc-1");
    await click(page, "button-confirm-delete-doc");
    expect(await screen.findByText("The file is in use")).toBeInTheDocument();
    page.api.delete(`${PATH}/:id`, { success: true });
    await click(page, "button-delete-doc-1");
    await click(page, "button-confirm-delete-doc");
    expect(await screen.findByText("Document deleted")).toBeInTheDocument();
    expect(page.sent("DELETE", `${PATH}/1`)).toHaveLength(2);
  });
});

describe("bales and attendance", () => {
  it("lists the worker's bales for a period and clears it", async () => {
    const page = openWorker("bales", {
      api: (api) =>
        api.get(`${WORKER}/bales`, ({ query }) =>
          query.get("startDate")
            ? []
            : [
                {
                  id: 1,
                  baleCode: "B-1",
                  productName: "Shirts",
                  weightKg: "50.5",
                  totalCost: "12.5",
                  status: "FINALIZED",
                  finalizedAt: "2026-04-02T10:00:00Z",
                },
                {
                  id: 2,
                  baleCode: "B-2",
                  productName: null,
                  weightKg: "45",
                  totalCost: null,
                  status: "SOLD",
                  finalizedAt: null,
                },
              ]
        ),
    });
    await screen.findByTestId("row-bale-1");
    expect(rowCells("row-bale-1").slice(0, 5)).toEqual(["B-1", "Shirts", "50.500", "$12.50", "FINALIZED"]);
    expect(rowCells("row-bale-2")).toEqual(["B-2", "—", "45.000", "$0.00", "SOLD", "—"]);
    await click(page, "bale-history-period");
    await page.user.click(await screen.findByText("This Month"));
    expect(await screen.findByText("No bale records in selected range")).toBeVisible();
    await click(page, "button-clear-bale-dates");
    expect(await screen.findByTestId("row-bale-1")).toBeVisible();
  });

  it("reads the worker's own attendance", async () => {
    const page = openWorker("attendance");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/attendance/worker/7")).toHaveLength(1));
  });
});

describe("small helpers", () => {
  it("shortens names and formats unknown amounts as zero", () => {
    expect(getInitials("  marie  claire uwase ")).toBe("MC");
    expect(formatUsdOrZero("abc")).toBe("$0.00");
    expect(formatUsdOrZero("12.5")).toBe("$12.50");
    expect(fmtNum("abc")).toBe("0.00");
  });
});
