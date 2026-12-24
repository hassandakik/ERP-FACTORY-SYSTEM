/** Capture browser downloads in jsdom, which has no object URLs. */
import { vi } from "vitest";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";

/** What GET /api/excel-export/appearance answers; every list export reads it first. */
export const EXCEL_APPEARANCE = { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Company One" };

export interface CapturedDownload {
  name: string;
  blob: Blob;
}

/** Records every file the page saves until the returned `restore` is called. */
export function captureDownloads() {
  const files: CapturedDownload[] = [];
  const blobs = new Map<string, Blob>();
  const before = {
    create: Object.getOwnPropertyDescriptor(URL, "createObjectURL"),
    revoke: Object.getOwnPropertyDescriptor(URL, "revokeObjectURL"),
  };
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: (blob: Blob) => {
      const url = `blob:test/${blobs.size + 1}`;
      blobs.set(url, blob);
      return url;
    },
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => undefined });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    const blob = blobs.get(this.href);
    if (blob) files.push({ name: this.download, blob });
  });
  return {
    files,
    names: () => files.map((file) => file.name),
    json: async (name: string): Promise<unknown> => {
      const file = files.findLast((entry) => entry.name === name);
      if (!file) throw new Error(`${name} was not downloaded; got ${files.map((entry) => entry.name).join(", ")}`);
      return JSON.parse(await file.blob.text());
    },
    restore: () => {
      click.mockRestore();
      for (const [key, descriptor] of [
        ["createObjectURL", before.create],
        ["revokeObjectURL", before.revoke],
      ] as const) {
        if (descriptor) Object.defineProperty(URL, key, descriptor);
        else Reflect.deleteProperty(URL, key);
      }
    },
  };
}

/** The start of a real workbook, which the page checks before saving, followed by `text`. */
export const workbookBytes = (text = "") => new Uint8Array([0x50, 0x4b, 3, 4, ...new TextEncoder().encode(text)]);
