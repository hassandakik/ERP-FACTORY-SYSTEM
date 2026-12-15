import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLabelBannerImage } from "@/lib/labelBannerDownload";

function stubResponse(body: Blob, status = 200) {
  const response = { ok: status >= 200 && status < 300, status, blob: async () => body };
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("fetchLabelBannerImage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("downloads the full-resolution image without the browser cache", async () => {
    const fetchMock = stubResponse(new Blob(["jpeg"], { type: "image/jpeg" }));

    const { blob, filename } = await fetchLabelBannerImage("gold", 1700000000000);

    expect(filename).toBe("hmd-gold.jpg");
    expect(blob.size).toBe(4);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("&download=1");
    expect(init).toMatchObject({ credentials: "include", cache: "no-store" });
  });

  it("names png and webp downloads by their content type", async () => {
    stubResponse(new Blob(["png"], { type: "image/png" }));
    await expect(fetchLabelBannerImage("red")).resolves.toMatchObject({ filename: "hmd-red.png" });
    stubResponse(new Blob(["webp"], { type: "image/webp" }));
    await expect(fetchLabelBannerImage("red")).resolves.toMatchObject({ filename: "hmd-red.webp" });
  });

  it("reports the status when the image is unavailable", async () => {
    stubResponse(new Blob(["missing"]), 404);
    await expect(fetchLabelBannerImage("gold")).rejects.toThrow("Image unavailable (404)");
  });

  it("refuses an empty or non-image answer", async () => {
    stubResponse(new Blob(["<html>"], { type: "text/html" }));
    await expect(fetchLabelBannerImage("gold")).rejects.toThrow("The server did not return a valid banner image.");
    stubResponse(new Blob([], { type: "image/png" }));
    await expect(fetchLabelBannerImage("gold")).rejects.toThrow("The server did not return a valid banner image.");
  });
});
