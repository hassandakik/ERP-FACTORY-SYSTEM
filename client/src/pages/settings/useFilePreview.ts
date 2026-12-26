import { useCallback, useEffect, useRef, useState } from "react";
import { getPreviewType } from "./FileStorageSections";
import type { PreviewState, StoredFile } from "./FileStorageTabTypes";
import { settingsExportsText } from "@/i18n/catalog/settings-exports";

/** In-page preview of a stored file (PDF/image blob, CSV/Excel rows, text). Owns the blob URL lifetime. */
export function useFilePreview() {
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const previewBlobUrl = useRef<string | null>(null);
  // The file being shown; an answer for a preview that was closed or replaced is dropped.
  const current = useRef<symbol | null>(null);

  const openPreview = async (file: StoredFile) => {
    const type = getPreviewType(file);
    const request = Symbol(file.fileName);
    current.current = request;
    const show = (next: PreviewState) => {
      if (current.current === request) setPreview(next);
    };
    show({ file, type, loading: true });
    try {
      const res = await fetch(`/api/files/${file.id}/preview`, { credentials: "include" });
      if (!res.ok) throw new Error(settingsExportsText("settings-exports.failed"));

      if (type === "pdf" || type === "image") {
        const blob = await res.blob();
        if (current.current !== request) return;
        const url = URL.createObjectURL(blob);
        previewBlobUrl.current = url;
        show({ file, type, blobUrl: url, loading: false });
      } else if (type === "csv") {
        const text = await res.text();
        show({ file, type, rows: parseCsvPreviewRows(text), loading: false });
      } else if (type === "text") {
        const text = await res.text();
        show({ file, type, text, loading: false });
      } else if (type === "excel") {
        show(await excelPreview(file, await res.arrayBuffer()));
      } else {
        show({ file, type: "unsupported", loading: false });
      }
    } catch {
      show({ file, type, loading: false, error: true });
    }
  };

  const revokePreviewUrl = useCallback(() => {
    if (previewBlobUrl.current) {
      URL.revokeObjectURL(previewBlobUrl.current);
      previewBlobUrl.current = null;
    }
  }, []);

  const closePreview = useCallback(() => {
    current.current = null;
    revokePreviewUrl();
    setPreview(null);
  }, [revokePreviewUrl]);

  useEffect(
    () => () => {
      current.current = null;
      revokePreviewUrl();
    },
    [revokePreviewUrl]
  );

  return { preview, openPreview, closePreview };
}

/** The first sheet's cells as text; a workbook that cannot be read has no preview. */
async function excelPreview(file: StoredFile, content: ArrayBuffer): Promise<PreviewState> {
  try {
    const { readFromBuffer } = await import("@/lib/excelHelper");
    const rows: string[][] = [];
    (await readFromBuffer(content)).worksheets[0].eachRow((row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell) => cells.push(cell.text));
      rows.push(cells);
    });
    return { file, type: "excel", rows, loading: false };
  } catch {
    return { file, type: "unsupported", loading: false };
  }
}

/** Split CSV text into rows, honouring double-quoted cells (quotes are dropped). */
export function parseCsvPreviewRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const result: string[] = [];
      let cur = "";
      let inQ = false;
      for (const ch of line) {
        if (ch === '"') {
          inQ = !inQ;
        } else if (ch === "," && !inQ) {
          result.push(cur);
          cur = "";
        } else {
          cur += ch;
        }
      }
      result.push(cur);
      return result;
    });
}
