import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import { downloadBlob } from "@/lib/downloadBlob";
import { REPORT_STORAGE_UNAVAILABLE_CODE } from "@shared/reportBuilder/pilotRoles";

/** Shown instead of the panel's generic failure when the server has no private report storage. */
export const REPORT_STORAGE_UNAVAILABLE_MESSAGE =
  "Report storage is not set up on the server yet, so workbooks cannot be imported and reports cannot be generated, previewed or downloaded. An administrator needs to add the private storage disk and encryption key.";

/** The message to show for a failed request: the storage notice, or the panel's own failure text. */
export function panelFailureMessage(error: unknown, failureMessage: string): string {
  const code = (error as { code?: unknown } | null)?.code;
  return code === REPORT_STORAGE_UNAVAILABLE_CODE ? REPORT_STORAGE_UNAVAILABLE_MESSAGE : failureMessage;
}

export interface PanelWork {
  busy: boolean;
  error: string;
  setError: (message: string) => void;
  /** False once the panel unmounts; stale async responses must not update state. */
  alive: MutableRefObject<boolean>;
  /** Runs one request at a time (busy lock); failures surface `failureMessage`, or the storage notice. */
  run: (work: () => Promise<void>) => Promise<void>;
}

export function usePanelWork(disabled: boolean, failureMessage: string): PanelWork {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const alive = useRef(true),
    locked = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = async (work: () => Promise<void>) => {
    if (disabled || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      if (alive.current) setError(panelFailureMessage(failure, failureMessage));
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  };
  return { busy, error, setError, alive, run };
}

export interface DownloadedReport {
  blob: Blob;
  sha256: string;
  filename: string;
}

interface ExpectedReport {
  sha256: string;
  /** When known (archived artifacts), the exact byte size the blob must have. */
  sizeBytes?: number;
  mismatch: string;
  integrityFailure: string;
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Checks response metadata, then the SHA-256 of the actual received bytes, before any download is offered. */
export async function verifyDownloadedReport(result: DownloadedReport, expected: ExpectedReport): Promise<void> {
  if (
    result.sha256 !== expected.sha256 ||
    (expected.sizeBytes !== undefined && result.blob.size !== expected.sizeBytes) ||
    result.blob.size < 1 ||
    result.blob.size > REPORT_OUTPUT_LIMITS.bytes
  )
    throw Error(expected.mismatch);
  // Verify the actual received bytes, not just the response metadata.
  if ((await sha256Hex(result.blob)) !== expected.sha256) throw Error(expected.integrityFailure);
}

export function saveVerifiedReport(result: DownloadedReport): void {
  downloadBlob(result.blob, /^report-\d{4}-\d{2}-\d{2}\.xlsx$/.test(result.filename) ? result.filename : "report.xlsx");
}
