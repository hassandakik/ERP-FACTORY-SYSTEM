/** Saving the app's own files so the prepared workspace can be reopened without a connection. */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as workspace from "@/lib/offline/loadOfflineSavedWorkspace";
import { prepareSavedWorkspaceAssets } from "@/lib/offline/prepareSavedWorkspaceAssets";

const ENTRY = "/assets/index-abcdef12.js";
const VIEWER = "/assets/viewer-1234567.css";

function pageBuild(manifest?: string, entry = ENTRY) {
  document.head.innerHTML =
    `<script type="module" src="${entry}"></script>` +
    (manifest === undefined ? "" : `<meta name="erp-offline-assets" content="${manifest}">`);
}

function worker(answer: unknown) {
  const postMessage = vi.fn((_message: unknown, [port]: MessagePort[]) => port.postMessage(answer));
  vi.stubGlobal("navigator", { ...navigator, serviceWorker: { controller: answer === null ? null : { postMessage } } });
  return postMessage;
}

beforeEach(() => {
  vi.spyOn(workspace, "loadOfflineSavedWorkspace").mockResolvedValue({ default: () => createElement("div") });
  vi.spyOn(workspace, "loadAppToaster").mockResolvedValue({ default: () => createElement("div") });
});
afterEach(() => {
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("offline app files", () => {
  it("asks the service worker to keep this build's files", async () => {
    pageBuild(`${ENTRY} ${VIEWER}`);
    const postMessage = worker({ ready: true });
    await prepareSavedWorkspaceAssets();
    expect(postMessage.mock.calls[0][0]).toEqual({ type: "PREPARE_OFFLINE_SHELL", entry: ENTRY, assets: [VIEWER] });
  });

  it("says why it cannot", async () => {
    worker(null);
    await expect(prepareSavedWorkspaceAssets()).rejects.toThrow("Reload online once");
    worker({ ready: false });
    pageBuild(ENTRY, "https://elsewhere.example/assets/index-abcdef12.js");
    await expect(prepareSavedWorkspaceAssets()).rejects.toThrow("couldn't be identified");
    pageBuild();
    await expect(prepareSavedWorkspaceAssets()).rejects.toThrow("assets are missing");
    pageBuild(`${ENTRY} /api/secrets`);
    await expect(prepareSavedWorkspaceAssets()).rejects.toThrow("Invalid offline workspace asset");
    pageBuild(VIEWER);
    await expect(prepareSavedWorkspaceAssets()).rejects.toThrow("does not match this page");
    pageBuild(ENTRY);
    await expect(prepareSavedWorkspaceAssets()).rejects.toThrow("couldn't be made reopenable");
  });
});
