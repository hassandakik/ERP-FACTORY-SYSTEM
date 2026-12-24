/** Captures the files a screen saves, and the windows it opens to print, in the order they were made. */
import fs from "node:fs";
import ExcelJS from "exceljs";
import { afterEach, vi } from "vitest";

const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
afterEach(() => {
  vi.restoreAllMocks();
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});

export interface SavedFile {
  name: string;
  blob: Blob;
}

export function captureDownloads(): SavedFile[] {
  const saved: SavedFile[] = [];
  let latest: Blob | null = null;
  URL.createObjectURL = (blob: Blob | MediaSource) => {
    if (blob instanceof Blob) latest = blob;
    return "blob:test-download";
  };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download && latest) saved.push({ name: this.download, blob: latest });
  });
  // Outside a browser jsPDF saves through the file system instead of a download link.
  const writeFile = fs.writeFileSync.bind(fs);
  vi.spyOn(fs, "writeFileSync").mockImplementation((file, data, options) => {
    if (typeof file !== "string" || !/^[^/]+\.pdf$/.test(file)) return writeFile(file, data, options);
    saved.push({ name: file, blob: new Blob([String(data)], { type: "application/pdf" }) });
  });
  return saved;
}

function bytesOf(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      reader.result instanceof ArrayBuffer ? resolve(reader.result) : reject(new Error("The file has no bytes"));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

/** Every worksheet of a saved workbook as rows of cell values. */
export async function readWorkbook({ blob }: SavedFile): Promise<Record<string, unknown[][]>> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await bytesOf(blob));
  return Object.fromEntries(
    book.worksheets.map((sheet) => [
      sheet.name,
      Array.from({ length: sheet.rowCount }, (_, row) =>
        Array.from({ length: sheet.columnCount }, (_, column) => sheet.getRow(row + 1).getCell(column + 1).value)
      ),
    ])
  );
}

/** The rows of every worksheet of a saved workbook, one after another. */
export const workbookRows = async (file: SavedFile) => Object.values(await readWorkbook(file)).flat();

/** Collects the HTML of print windows instead of opening them; `blocked` acts as a pop-up blocker. */
export function capturePrints(blocked = false): string[] {
  const pages: string[] = [];
  vi.spyOn(window, "open").mockImplementation(() => {
    if (blocked) return null;
    const frame = document.createElement("iframe");
    // Stands in for a separate pop-up window; titled so the page's axe scan accepts it.
    frame.title = "Print pop-up";
    document.body.append(frame);
    const target = frame.contentWindow;
    if (!target) return null;
    vi.spyOn(target.document, "write").mockImplementation((html: string) => {
      pages.push(html);
    });
    target.focus = () => undefined;
    target.print = () => frame.remove();
    return target;
  });
  return pages;
}

/** The text of a saved file, such as a CSV. */
export const textOf = async ({ blob }: SavedFile) => new TextDecoder().decode(await bytesOf(blob));
