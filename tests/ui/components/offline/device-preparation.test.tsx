/**
 * Preparing this device for offline use: the passphrase, the download, what was saved,
 * locking and unlocking. The real download and encryption run on in-memory storage.
 */
import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OfflinePrepPanel } from "@/components/OfflinePrepPanel";
import { installOfflineBackgroundTransport } from "@/lib/offline/offlineBackgroundTransport";
import { publish } from "@/lib/offline/offlineBackgroundStatus";
import { revokeOfflineReadScope } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { installMemoryOfflineDb } from "../../offline/memoryOfflineDb";

vi.hoisted(() => vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1"));

const PASSPHRASE = "a long device passphrase";

beforeEach(() => {
  revokeOfflineReadScope();
  installMemoryOfflineDb();
});

let scope = "";
/** An authorized download, marked by the server with the account and company it belongs to. */
const download = (body: object) => () => respond(200, body, { "X-ERP-Offline-Core-Scope": scope });

function device(options: RenderPageOptions = {}) {
  const page = renderPage(<OfflinePrepPanel />, {
    role: "Company Owner",
    company: { companyType: "properties" },
    ...options,
    api: (api) => {
      api.get("/api/auth/session-company", { companyId: 1 });
      api.get("/api/company-settings", download({ baseCurrency: "USD" }));
      api.get("/api/my-erp-pages", download({ pageKeys: [], fullAccess: true }));
      api.get("/api/exchange-rates", download([{ id: 1, rate: "600" }]));
      options.api?.(api);
    },
  });
  scope = `1:${encodeURIComponent(page.session.user.id)}`;
  installOfflineBackgroundTransport((input, init) => fetch(input, init));
  return page;
}

async function prepare(page: ReturnType<typeof device>) {
  await page.user.type(await screen.findByLabelText(/passphrase/i), PASSPHRASE);
  await page.user.click(screen.getByTestId("button-prepare-offline"));
}

describe("Preparing this device", () => {
  it("asks for a longer passphrase before downloading anything", async () => {
    const page = device();
    expect(await screen.findByText("Not prepared")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText(/passphrase/i), "short");
    const before = page.api.calls.length;
    await page.user.click(screen.getByTestId("button-prepare-offline"));
    expect(await screen.findByText(/at least 12/i)).toBeInTheDocument();
    expect(page.api.calls).toHaveLength(before);
  });

  it("downloads, shows what was saved, and can be locked and unlocked", async () => {
    const page = device();
    await prepare(page);
    expect(await screen.findByRole("region", { name: "Prepared offline scopes" })).toHaveTextContent(/complete/);
    expect(await screen.findByLabelText(/passphrase/i)).toHaveValue("");
    await page.user.click(screen.getByRole("button", { name: /^Lock/ }));
    expect(await screen.findByText("Prepared · Locked")).toBeInTheDocument();

    const field = screen.getByLabelText(/passphrase/i);
    await page.user.type(field, "not the passphrase");
    await page.user.click(screen.getByRole("button", { name: /^Unlock/ }));
    expect(await screen.findByText("Unlock failed")).toBeInTheDocument();
    await page.user.type(field, PASSPHRASE);
    await page.user.click(screen.getByRole("button", { name: /^Unlock/ }));
    expect(await screen.findByText("Offline snapshots unlocked")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Lock/ })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("pauses and resumes automatic preparation once unlocked", async () => {
    const page = device();
    expect(await screen.findByText("Prepare and unlock this device first.")).toBeInTheDocument();
    await prepare(page);
    const toggle = await screen.findByRole("button", { name: /automatic preparation$/ });
    await waitFor(() => expect(toggle).toBeEnabled());
    const first = toggle.textContent;
    await page.user.click(toggle);
    expect(toggle.textContent).not.toBe(first);
    await page.user.click(toggle);
    expect(toggle).toHaveTextContent(String(first));
    act(() =>
      publish({
        companyId: 1,
        userId: page.session.user.id,
        state: "refreshing",
        completed: 3,
        total: 4,
        lastUpdatedAt: Date.now(),
        detail: "Refreshing locations",
      })
    );
    expect(screen.getByText("Refreshing locations")).toBeInTheDocument();
    const progress = screen.getByRole("progressbar", { name: "Automatic offline data preparation" });
    expect(progress).toHaveAttribute("aria-valuenow", "75");
  });

  it("saves nothing when one part cannot be downloaded", async () => {
    const page = device({ api: (api) => api.get("/api/exchange-rates", respond(500, { message: "down" })) });
    await prepare(page);
    await waitFor(() => expect(screen.getByTestId("button-prepare-offline")).toBeEnabled());
    expect(screen.getAllByText(/OFFLINE_PREP_HTTP_500/)).not.toHaveLength(0);
    expect(screen.queryByRole("region", { name: "Prepared offline scopes" })).not.toBeInTheDocument();
    expect(screen.getByText("Not prepared")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /dataset details/ }));
    expect(screen.getAllByText(/OFFLINE_PREP_HTTP_500/)).toHaveLength(1);
  });

  it("can be cancelled while downloading", async () => {
    let release: () => void = () => undefined;
    const page = device({
      api: (api) =>
        api.get("/api/exchange-rates", async () => {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
          return download([])();
        }),
    });
    await prepare(page);
    await page.user.click(await screen.findByRole("button", { name: "Cancel preparation" }));
    release();
    await waitFor(() => expect(screen.getByTestId("button-prepare-offline")).toBeEnabled());
    expect(screen.getByText("Not prepared")).toBeInTheDocument();
  });
});
