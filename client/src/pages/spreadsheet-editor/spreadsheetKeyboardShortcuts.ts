// Extracted from ./useSpreadsheetEditorNavigation.ts: the Excel-style keyboard shortcuts of the spreadsheet editor.
import type { MutableRefObject } from "react";
import type { WorkbookInstance } from "@fortune-sheet/react";
import { indexToColLetter } from "./SpreadsheetEditorFortuneToXlsx";

interface Selection {
  row: number[];
  column: number[];
}

type SequenceAction = (workbook: WorkbookInstance | null, sel: Selection) => void;

/** Last keys of a multi-key sequence, by "<sequence so far>:<key>". */
const SEQUENCE_ACTIONS = new Map<string, SequenceAction>([
  ["alt-h-d:r", (workbook, sel) => workbook?.deleteRowOrColumn?.("row", sel.row[0], sel.row[1])],
  ["alt-h-d:c", (workbook, sel) => workbook?.deleteRowOrColumn?.("column", sel.column[0], sel.column[1])],
  ["alt-i:r", (workbook, sel) => workbook?.insertRowOrColumn?.("row", sel.row[0], 1, "lefttop")],
  ["alt-i:c", (workbook, sel) => workbook?.insertRowOrColumn?.("column", sel.column[0], 1, "lefttop")],
]);

/** The sequence a key advances to (Alt+H, Alt+I, then D after Alt+H), or null. */
function nextSequence(seq: string, key: string, alt: boolean): string | null {
  if (seq === "" && alt && key === "h") return "alt-h";
  if (seq === "" && alt && key === "i") return "alt-i";
  if (seq === "alt-h" && key === "d") return "alt-h-d";
  return null;
}

/** =SUM over the contiguous non-empty cells above (r, c), or =SUM() when there are none. */
function autoSumFormula(workbook: WorkbookInstance | null, r: number, c: number): string {
  // Walk upward to find the contiguous non-empty range
  let startRow = r - 1;
  while (startRow >= 0) {
    const val = workbook?.getCellValue?.(startRow, c);
    if (val === null || val === undefined || val === "") break;
    startRow--;
  }
  startRow++; // first non-empty row
  const col = indexToColLetter(c);
  return startRow < r ? `=SUM(${col}${startRow + 1}:${col}${r})` : `=SUM()`;
}

/** Keeps a shortcut key from the grid, which would open the selected cell for typing and overwrite it. */
function consume(e: KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
}

export interface ShortcutRefs {
  workbookRef: MutableRefObject<WorkbookInstance | null>;
  hasInteractedRef: MutableRefObject<boolean>;
  seqRef: MutableRefObject<string>;
  seqTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
}

export function createSpreadsheetKeyHandler({ workbookRef, hasInteractedRef, seqRef, seqTimerRef }: ShortcutRefs) {
  const resetSeq = () => {
    seqRef.current = "";
    if (seqTimerRef.current) clearTimeout(seqTimerRef.current);
  };

  const armTimer = () => {
    if (seqTimerRef.current) clearTimeout(seqTimerRef.current);
    seqTimerRef.current = setTimeout(resetSeq, 1500);
  };

  const getSel = (): Selection | null => {
    const sel = workbookRef.current?.getSelection?.();
    return Array.isArray(sel) && sel.length > 0 ? sel[0] : null;
  };

  /** Runs an action on the current selection after the sequence is complete. */
  const runOnSelection = (e: KeyboardEvent, action: (sel: Selection) => void) => {
    consume(e);
    resetSeq();
    const sel = getSel();
    if (!sel) return;
    hasInteractedRef.current = true;
    action(sel);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    const alt = e.altKey;

    // ── Alt + = : AutoSum ──────────────────────────────────────────────
    if (alt && key === "=") {
      runOnSelection(e, (sel) => {
        const r = sel.row[0];
        const c = sel.column[0];
        workbookRef.current?.setCellValue?.(r, c, autoSumFormula(workbookRef.current, r, c));
      });
      return;
    }

    // ── Multi-key sequences ────────────────────────────────────────────
    const seq = seqRef.current;

    // Ignore plain modifier keypresses so they don't corrupt the sequence
    if (["alt", "control", "shift", "meta"].includes(key)) return;

    const advanced = nextSequence(seq, key, alt);
    if (advanced) {
      consume(e);
      seqRef.current = advanced;
      armTimer();
      return;
    }

    const action = SEQUENCE_ACTIONS.get(`${seq}:${key}`);
    if (action) {
      runOnSelection(e, (sel) => action(workbookRef.current, sel));
      return;
    }

    // Key doesn't advance any sequence — reset
    if (seq !== "") resetSeq();
  };

  /** Clears a pending sequence when the listener is removed. */
  const dispose = () => {
    if (seqTimerRef.current) clearTimeout(seqTimerRef.current);
    seqRef.current = "";
  };
  return { handleKeyDown, dispose };
}
