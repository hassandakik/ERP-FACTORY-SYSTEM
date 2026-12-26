import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReleaseInformation } from "@/components/sidebar/ReleaseInformation";
import { readReleaseHistory } from "../../scripts/lib/releaseNotes.mjs";
import { fetchReleaseHistory, readReleaseBuild, releaseHistoryUrl } from "@/lib/releaseBuild";
import { resetInterfaceLanguage, setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";

function renderWithQueryClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ReleaseInformation />
    </QueryClientProvider>
  );
}

const releaseHistory = readReleaseHistory(process.cwd());

describe("ERP release information", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    setInterfaceLanguage("en");
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith("/release-history.json")
        ? new Response(JSON.stringify(releaseHistory), { headers: { "Content-Type": "application/json" } })
        : new Response(null, { status: 404 })
    );
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    resetInterfaceLanguage();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("displays the current Git-tracked version and opens its release history", async () => {
    const current = releaseHistory[0];
    renderWithQueryClient();
    const trigger = screen.getByRole("button", { name: `v${current.version}, release history` });
    expect(trigger).toHaveTextContent(`v${current.version}`);
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: `Dakzo Systems · v${current.version}` });
    expect(await within(dialog).findByText(current.changes[0])).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith(releaseHistoryUrl(), expect.objectContaining({ credentials: "omit", cache: "no-store" }));
    expect(within(dialog).getByText("Git commit")).toBeVisible();
    expect(within(dialog).getByText("Build time (UTC)")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close dialog" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("rejects old notes even if a cached response claims the new version", async () => {
    const meta = document.createElement("meta");
    meta.name = "dakzo-release";
    meta.content = JSON.stringify({ version: "9.9.9", commit: "new-build-1234567890", builtAt: "2026-12-26T00:00:00Z" });
    document.head.appendChild(meta);
    try {
      const response = (buildCommit: string) =>
        new Response(JSON.stringify([{ version: "9.9.9", date: "2026-12-26", changes: ["Exact notes"], buildCommit }]));
      fetchMock.mockResolvedValueOnce(response("old-build-1234567890"));
      await expect(fetchReleaseHistory()).rejects.toThrow("release-history-build-mismatch");
      fetchMock.mockResolvedValueOnce(response("new-build-1234567890"));
      await expect(fetchReleaseHistory()).resolves.toMatchObject([{ version: "9.9.9", changes: ["Exact notes"] }]);
    } finally {
      meta.remove();
    }
  });

  it("reads the build identity from the index.html meta tag", () => {
    const meta = document.createElement("meta");
    meta.name = "dakzo-release";
    meta.content = JSON.stringify({ version: "9.9.9", commit: "abcdef1234567890", builtAt: "2026-12-21T00:00:00Z" });
    document.head.appendChild(meta);
    try {
      expect(readReleaseBuild()).toEqual({
        version: "9.9.9",
        commit: "abcdef1234567890",
        builtAt: "2026-12-21T00:00:00Z",
      });
      expect(releaseHistoryUrl()).toBe("/release-history.json?v=9.9.9&b=abcdef123456");
    } finally {
      meta.remove();
    }
  });
});
