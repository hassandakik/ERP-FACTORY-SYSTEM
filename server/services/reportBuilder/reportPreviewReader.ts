import { SaxesParser, type SaxesTagNS } from "saxes";
import {
  REPORT_OUTPUT_LIMITS as L,
  type ReportPreviewCell,
  type ReportPreviewPageCommand,
  type ReportPreviewPage,
} from "@shared/reportBuilder/generationCommands";
import { WORKSHEET_LAYOUT_LIMITS } from "@shared/reportBuilder/worksheetLayout";
import { readBoundedWorkbookZip } from "./importZip";
import { child, children, NS, parseXml } from "./importXml";
import { cellPosition } from "./importSheet";
import { artifactDigest } from "./generatedArtifact";
import { TemplateError } from "./templateAccess";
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
function readPreviewEntries(
  entries: Map<string, Buffer>,
  digest: string,
  command: ReportPreviewPageCommand
): ReportPreviewPage {
  const workbook = parseXml(entries.get("xl/workbook.xml"));
  if (workbook.name !== "workbook" || workbook.uri !== NS) return fail();
  const sheetNames = children(child(workbook, "sheets") ?? workbook, "sheet").map((s) => {
    if ((s.attrs.state ?? "visible") !== "visible" || !s.attrs.name) return fail();
    return s.attrs.name;
  });
  if (!sheetNames.length || sheetNames.length > 32 || command.sheetIndex >= sheetNames.length) return fail();
  const sheet = entries.get("xl/worksheets/sheet" + (command.sheetIndex + 1) + ".xml");
  if (!sheet) return fail();
  const cells: ReportPreviewCell[] = [];
  const parser = new SaxesParser({ xmlns: true });
  let current: {
    row: number;
    column: number;
    type: string;
    styleId: number;
    text: string;
    value: string;
    visible: boolean;
  } | null = null;
  let leaf = "",
    depth = 0,
    nodes = 0,
    lastRow = 0,
    lastColumn = 0,
    cellCount = 0;
  parser.on("doctype", fail);
  parser.on("error", fail);
  const attr = (tag: SaxesTagNS, name: string) =>
    Object.values(tag.attributes).find((a) => a.local === name && !a.uri)?.value;
  parser.on("opentag", (tag: SaxesTagNS) => {
    if (++depth > 64 || ++nodes > 1500000) return fail();
    if (depth === 1 && (tag.local !== "worksheet" || tag.uri !== NS)) return fail();
    if (tag.uri !== NS) return;
    if (tag.local === "f") return fail();
    if (tag.local === "c") {
      if (current || ++cellCount > WORKSHEET_LAYOUT_LIMITS.occupiedCells) return fail();
      const [row, column] = cellPosition(attr(tag, "r") ?? "");
      lastRow = Math.max(lastRow, row);
      lastColumn = Math.max(lastColumn, column);
      const styleId = Number(attr(tag, "s") ?? 0);
      if (!Number.isSafeInteger(styleId) || styleId < 0 || styleId > 4095) return fail();
      const type = attr(tag, "t") ?? "n";
      if (!["n", "b", "inlineStr"].includes(type)) return fail();
      current = {
        row,
        column,
        type,
        styleId,
        text: "",
        value: "",
        visible:
          row >= command.row &&
          row < command.row + L.previewRows &&
          column >= command.column &&
          column < command.column + L.previewColumns,
      };
    } else if (current && (tag.local === "t" || tag.local === "v")) leaf = tag.local;
  });
  const append = (text: string) => {
    if (!current?.visible) return;
    if (leaf === "t") current.text += text;
    if (leaf === "v") current.value += text;
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", (tag: SaxesTagNS) => {
    if (tag.uri === NS) {
      if (tag.local === "t" || tag.local === "v") leaf = "";
      if (tag.local === "c" && current) {
        if (current.visible) {
          let value: ReportPreviewCell["value"] = null,
            truncated = false;
          if (current.type === "inlineStr") {
            const text = decodeLiteral(current.text);
            truncated = text.length > L.previewTextChars;
            value = text.slice(0, L.previewTextChars);
          } else if (current.type === "b") {
            if (!["0", "1"].includes(current.value)) return fail();
            value = current.value === "1";
          } else if (current.value) {
            if (
              !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(current.value) ||
              !Number.isFinite(Number(current.value))
            )
              return fail();
            value = Number(current.value);
          }
          cells.push({ row: current.row, column: current.column, styleId: current.styleId, value, truncated });
        }
        current = null;
        leaf = "";
      }
    }
    depth--;
  });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(sheet)).close();
  if (depth || current) return fail();
  return {
    runId: command.runId,
    artifactSha256: digest,
    sheetIndex: command.sheetIndex,
    sheetNames,
    row: command.row,
    column: command.column,
    lastRow,
    lastColumn,
    cells,
  };
}
