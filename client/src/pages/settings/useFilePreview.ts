import { useCallback, useEffect, useRef, useState } from "react";
import { getPreviewType } from "./FileStorageSections";
import type { PreviewState, StoredFile } from "./FileStorageTabTypes";

/** In-page preview of a stored file (PDF/image blob, CSV/Excel rows, text). Owns the blob URL lifetime. */
export function useFilePreview() {
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const previewBlobUrl = useRef<string | null>(null);

  const openPreview = async (file: StoredFile) => {
    const { readFromBuffer } = await import("@/lib/excelHelper");
    const type = getPreviewType(file);
    setPreview({ file, type, loading: true });
    try {
      const res = await fetch(`/api/files/${file.id}/preview`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");

      if (type === "pdf" || type === "image") {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        previewBlobUrl.current = url;
        setPreview({ file, type, blobUrl: url, loading: false });
      } else if (type === "csv") {
        const text = await res.text();
        setPreview({ file, type, rows: parseCsvPreviewRows(text), loading: false });
      } else if (type === "text") {
        const text = await res.text();
        setPreview({ file, type, text, loading: false });
      } else if (type === "excel") {
        const ab = await res.arrayBuffer();
        try {
          const wb = await readFromBuffer(ab);
          const sheet = wb.worksheets[0];
          const rows: unknown[][] = [];
          sheet.eachRow((row) => {
            rows.push((row.values as unknown[]).slice(1));
          });
          setPreview({ file, type, rows, loading: false });
        } catch {
          setPreview({ file, type: "unsupported", loading: false });
        }
      } else {
        setPreview({ file, type: "unsupported", loading: false });
      }
    } catch {
      setPreview((p) => (p ? { ...p, loading: false, error: true } : null));
    }
  };

  const revokePreviewUrl = useCallback(() => {
    if (previewBlobUrl.current) {
      URL.revokeObjectURL(previewBlobUrl.current);
      previewBlobUrl.current = null;
    }
  }, []);

  const closePreview = useCallback(() => {
    revokePreviewUrl();
    setPreview(null);
  }, [revokePreviewUrl]);

  useEffect(() => () => revokePreviewUrl(), [revokePreviewUrl]);

  return { preview, openPreview, closePreview };
}

/** Split CSV text into rows, honouring double-quoted cells (quotes are dropped). */
export function parseCsvPreviewRows(text: string): string[][] {
  return text
    .split("\n")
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
