import { SaxesParser, type SaxesTagNS } from "saxes";
import {
  REPORT_OUTPUT_LIMITS as L,
  type ReportPreviewCell,
  type ReportPreviewPageCommand,
  type ReportPreviewPage,
} from "@shared/reportBuilder/generationCommands";
import { WORKSHEET_LAYOUT_LIMITS } from "@shared/reportBuilder/worksheetLayout";
import { readBoundedWorkbookZip } from "../automation-grant/importZip";
import { child, children, NS, parseXml } from "../automation-grant/importXml";
import { cellPosition } from "../automation-grant/importSheet";
import { artifactDigest } from "../automation-grant/generatedArtifact";
import { TemplateError } from "../templateAccess";
const fail = (): never => {
  throw new TemplateError("NOT_READY", "Unsupported generated preview workbook");
};
function decodeLiteral(text: string): string {
  // Decode Excel's escaped UTF-16 sequences once, including protected literal sequences.
  return text.replace(/_x([0-9a-fA-F]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
}
/** Read only the requested viewport from the renderer's own OOXML package.
 * The strict ZIP reader verifies sizes/CRC; the streaming sheet parser retains
 * at most one cell plus the small requested page rather than a dense worksheet.
 */
export function openGeneratedPreview(bytes: Buffer) {
  const entries = readBoundedWorkbookZip(bytes);
  const digest = artifactDigest(bytes);
  return (command: ReportPreviewPageCommand): ReportPreviewPage => readPreviewEntries(entries, digest, command);
}
export function readGeneratedPreview(bytes: Buffer, command: ReportPreviewPageCommand): ReportPreviewPage {
  return openGeneratedPreview(bytes)(command);
}
interface PreviewCellState {
  row: number;
  column: number;
  type: string;
  styleId: number;
  text: string;
  value: string;
  visible: boolean;
}
const PREVIEW_NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const attr = (tag: SaxesTagNS, name: string) =>
  Object.values(tag.attributes).find((a) => a.local === name && !a.uri)?.value;

function previewSheetNames(workbook: ReturnType<typeof parseXml>): string[] {
  return children(child(workbook, "sheets") ?? workbook, "sheet").map((s) => {
    if ((s.attrs.state ?? "visible") !== "visible" || !s.attrs.name) return fail();
    return s.attrs.name;
  });
}

function inViewport(command: ReportPreviewPageCommand, row: number, column: number): boolean {
  return (
    row >= command.row &&
    row < command.row + L.previewRows &&
    column >= command.column &&
    column < command.column + L.previewColumns
  );
}

/** Typed value of a finished visible cell: inline text, boolean or plain number only. */
function previewCellValue(current: PreviewCellState): Pick<ReportPreviewCell, "value" | "truncated"> {
  if (current.type === "inlineStr") {
    const text = decodeLiteral(current.text);
    return { value: text.slice(0, L.previewTextChars), truncated: text.length > L.previewTextChars };
  }
  if (current.type === "b") {
    if (!["0", "1"].includes(current.value)) return fail();
    return { value: current.value === "1", truncated: false };
  }
  if (!current.value) return { value: null, truncated: false };
  if (!PREVIEW_NUMBER.test(current.value) || !Number.isFinite(Number(current.value))) return fail();
  return { value: Number(current.value), truncated: false };
}

/** Streaming worksheet state: at most one open cell plus the requested page. */
class PreviewSheetScanner {
  readonly cells: ReportPreviewCell[] = [];
  current: PreviewCellState | null = null;
  depth = 0;
  lastRow = 0;
  lastColumn = 0;
  private leaf = "";
  private nodes = 0;
  private cellCount = 0;

  constructor(private readonly command: ReportPreviewPageCommand) {}

  open(tag: SaxesTagNS): void {
    this.enter(tag);
    if (tag.uri !== NS) return;
    if (tag.local === "f") return fail();
    if (tag.local === "c") this.current = this.openCell(tag);
    else if (this.current && (tag.local === "t" || tag.local === "v")) this.leaf = tag.local;
  }

  /** Bounds depth and node count; the root must be a SpreadsheetML worksheet. */
  private enter(tag: SaxesTagNS): void {
    if (++this.depth > 64 || ++this.nodes > 1500000) fail();
    if (this.depth === 1 && (tag.local !== "worksheet" || tag.uri !== NS)) fail();
  }

  private openCell(tag: SaxesTagNS): PreviewCellState {
    if (this.current || ++this.cellCount > WORKSHEET_LAYOUT_LIMITS.occupiedCells) return fail();
    const [row, column] = cellPosition(attr(tag, "r") ?? "");
    this.lastRow = Math.max(this.lastRow, row);
    this.lastColumn = Math.max(this.lastColumn, column);
    const styleId = Number(attr(tag, "s") ?? 0);
    if (!Number.isSafeInteger(styleId) || styleId < 0 || styleId > 4095) return fail();
    const type = attr(tag, "t") ?? "n";
    if (!["n", "b", "inlineStr"].includes(type)) return fail();
    return { row, column, type, styleId, text: "", value: "", visible: inViewport(this.command, row, column) };
  }

  append(text: string): void {
    if (!this.current?.visible) return;
    if (this.leaf === "t") this.current.text += text;
    if (this.leaf === "v") this.current.value += text;
  }

  close(tag: SaxesTagNS): void {
    if (tag.uri === NS) this.closeElement(tag.local);
    this.depth--;
  }

  private closeElement(local: string): void {
    if (local === "t" || local === "v") this.leaf = "";
    const current = this.current;
    if (local !== "c" || !current) return;
    if (current.visible) {
      this.cells.push({
        row: current.row,
        column: current.column,
        styleId: current.styleId,
        ...previewCellValue(current),
      });
    }
    this.current = null;
    this.leaf = "";
  }
}

function scanPreviewSheet(sheet: Buffer, command: ReportPreviewPageCommand): PreviewSheetScanner {
  const scanner = new PreviewSheetScanner(command);
  const parser = new SaxesParser({ xmlns: true });
  parser.on("doctype", fail);
  parser.on("error", fail);
  parser.on("opentag", (tag: SaxesTagNS) => scanner.open(tag));
  parser.on("text", (text: string) => scanner.append(text));
  parser.on("cdata", (text: string) => scanner.append(text));
  parser.on("closetag", (tag: SaxesTagNS) => scanner.close(tag));
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(sheet)).close();
  if (scanner.depth || scanner.current) return fail();
  return scanner;
}

function readPreviewEntries(
  entries: Map<string, Buffer>,
  digest: string,
  command: ReportPreviewPageCommand
): ReportPreviewPage {
  const workbook = parseXml(entries.get("xl/workbook.xml"));
  if (workbook.name !== "workbook" || workbook.uri !== NS) return fail();
  const sheetNames = previewSheetNames(workbook);
  if (!sheetNames.length || sheetNames.length > 32 || command.sheetIndex >= sheetNames.length) return fail();
  const sheet = entries.get("xl/worksheets/sheet" + (command.sheetIndex + 1) + ".xml");
  if (!sheet) return fail();
  const scanner = scanPreviewSheet(sheet, command);
  return {
    runId: command.runId,
    artifactSha256: digest,
    sheetIndex: command.sheetIndex,
    sheetNames,
    row: command.row,
    column: command.column,
    lastRow: scanner.lastRow,
    lastColumn: scanner.lastColumn,
    cells: scanner.cells,
  };
}
