/**
 * Pure pieces of the screen-feed transport: the viewer-bind message filter,
 * the legacy HTTP frame decoder, and the HTTP recovery upload.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FALLBACK_ENCODE_ERROR_CODE,
  blobToDataUrl,
  bindingKey,
  legacyDataUrlToBytes,
  legacyScreenFeedFrame,
  normalizedViewerBinding,
  sendScreenFeedHttpFallback,
  targetUrl,
} from "@/lib/screen-feed-binary-transport-helpers";

const JPEG_DATA_URL = `data:image/jpeg;base64,${btoa("abc")}`;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("screen-feed socket target", () => {
  it("prefers the configured socket URL and otherwise uses this origin", () => {
    expect(targetUrl()).toBe(`ws://${window.location.host}/ws`);
    vi.stubEnv("VITE_WS_URL", "wss://feed.example.test/ws");
    expect(targetUrl()).toBe("wss://feed.example.test/ws");
  });
});

describe("viewer binding", () => {
  it("accepts only a complete viewer-bind message", () => {
    expect(normalizedViewerBinding({ type: "other", userId: "u", tabId: "t" })).toBeNull();
    expect(normalizedViewerBinding({ type: "screen-feed:viewer-bind", userId: 7, tabId: "t" })).toBeNull();
    expect(normalizedViewerBinding({ type: "screen-feed:viewer-bind", userId: "u", tabId: null })).toBeNull();
    expect(normalizedViewerBinding({ type: "screen-feed:viewer-bind", userId: " u ", tabId: " t " })).toEqual({
      userId: "u",
      tabId: "t",
    });
    expect(bindingKey(null)).toBe("");
    expect(bindingKey({ userId: "u", tabId: "t" })).toBe("u:t");
  });
});

describe("legacy HTTP frame decoding", () => {
  it("decodes only base64 JPEG data URLs", () => {
    expect(legacyDataUrlToBytes(42)).toBeNull();
    expect(legacyDataUrlToBytes("no-comma")).toBeNull();
    expect(legacyDataUrlToBytes(",abc")).toBeNull();
    expect(legacyDataUrlToBytes(`data:image/png;base64,${btoa("abc")}`)).toBeNull();
    expect(legacyDataUrlToBytes("data:image/jpeg,abc")).toBeNull();
    expect(legacyDataUrlToBytes("data:image/jpg;base64,%%%")).toBeNull();
    expect(Array.from(legacyDataUrlToBytes(JPEG_DATA_URL) ?? [])).toEqual([97, 98, 99]);
  });

  it("builds an http-fallback frame with the best available capture time", () => {
    const binding = { userId: "u", tabId: "tab-1" };
    expect(legacyScreenFeedFrame(binding, { dataUrl: "bad" })).toBeNull();

    const client = legacyScreenFeedFrame(binding, {
      dataUrl: JPEG_DATA_URL,
      clientCapturedAt: "2026-01-01T00:00:00.000Z",
      capturedAt: "2026-01-02T00:00:00.000Z",
      clicks: [{ x: 1 }],
      cursor: { x: 2 },
      viewport: [1, 2],
      capture: "full",
    });
    expect(client?.header).toEqual({
      type: "screen-feed-frame",
      version: 1,
      tabId: "tab-1",
      capturedAt: "2026-01-01T00:00:00.000Z",
      metadata: { clicks: [{ x: 1 }], cursor: { x: 2 }, viewport: null, capture: null, transport: "http-fallback" },
    });

    const server = legacyScreenFeedFrame(binding, { dataUrl: JPEG_DATA_URL, capturedAt: "2026-01-02T00:00:00.000Z" });
    expect(server?.header.capturedAt).toBe("2026-01-02T00:00:00.000Z");
    expect(server?.header.metadata?.clicks).toEqual([]);

    const now = legacyScreenFeedFrame(binding, { dataUrl: JPEG_DATA_URL, clientCapturedAt: "", capturedAt: 5 });
    expect(Number.isNaN(Date.parse(String(now?.header.capturedAt)))).toBe(false);
  });
});

describe("HTTP recovery upload", () => {
  it("reads the frame as a data URL and posts it with its metadata", async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () => new Response(null, { status: 204 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const sent = await sendScreenFeedHttpFallback(
      { type: "screen-feed-frame", version: 1, tabId: "tab-1", capturedAt: "2026-01-01T00:00:00.000Z", metadata: {} },
      new Blob(["abc"], { type: "image/jpeg" })
    );

    expect(sent).toBe(true);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({
      tabId: "tab-1",
      clicks: [],
      cursor: null,
      clientCapturedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(body.dataUrl).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("rejects when the reader fails or yields no text", async () => {
    class FailingReader {
      error: DOMException | null = null;
      result: string | ArrayBuffer | null = null;
      onerror: (() => void) | null = null;
      onload: (() => void) | null = null;
      readAsDataURL() {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal("FileReader", FailingReader);
    await expect(blobToDataUrl(new Blob(["x"]))).rejects.toThrow(FALLBACK_ENCODE_ERROR_CODE);

    class BinaryReader extends FailingReader {
      readAsDataURL() {
        this.result = new ArrayBuffer(1);
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("FileReader", BinaryReader);
    await expect(blobToDataUrl(new Blob(["x"]))).rejects.toThrow(FALLBACK_ENCODE_ERROR_CODE);
  });
});
