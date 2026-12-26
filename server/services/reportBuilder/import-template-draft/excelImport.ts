import JSZip from "jszip";
import { createHash } from "node:crypto";
import { templateDefinitionSchema, type TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { readBoundedWorkbookZip } from "../automation-grant/importZip";
import { inspectPackage, relationships, tableRanges, type Relationship } from "../automation-grant/importPackage";
import { inspectSheet, type ImportedSheet } from "../automation-grant/importSheet";
import {
  CONTENT,
  NS,
  PKG,
  REL,
  XML_HEADER,
  child,
  children,
  element,
  parseXml,
  type XmlNode,
} from "../automation-grant/importXml";
import { REPORT_IMPORT_LIMITS as L, ReportImportError, invalid, limit } from "../importLimits";

export interface PreparedWorkbookImport {
  definition: TemplateDefinition;
  layoutBytes: Buffer;
  sha256: string;
  inspection: {
    worksheets: ImportedSheet[];
    excludedSheets: number;
    excludedChartSheets: number;
    styleCount: number;
    warnings: string[];
  };
}
const sheetType = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
function relationship(id: string, type: string, target: string) {
  return element("Relationship", { Id: id, Type: REL + "/" + type, Target: target });
}
function override(part: string, type: string) {
  return element("Override", { PartName: "/" + part, ContentType: type });
}

interface SheetCollection {
  sheets: ImportedSheet[];
  excludedSheets: number;
  excludedChartSheets: number;
  cellCount: number;
}
interface ImportContext {
  entries: Map<string, Buffer>;
  rels: Map<string, Relationship>;
  styleCount: number;
  zip: JSZip;
}
const SHEET_STATES = ["visible", "hidden", "veryHidden"];
const MAIN_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
const IMPORT_WARNINGS = [
  "ALL_CELL_CONTENT_REMOVED",
  "REVIEW_FORMULAS_AND_CONDITIONAL_RULES",
  "REVIEW_LAYOUT_AND_STYLE_TEXT",
  "OBJECTS_AND_EXTENSIONS_NOT_COPIED",
  "TABLE_REGIONS_REQUIRE_MAPPING",
];

/** Returns the worksheet part for a visible worksheet, or null after counting an excluded sheet. */
function visibleWorksheetTarget(ctx: ImportContext, descriptor: XmlNode, collection: SheetCollection): string | null {
  const relation = ctx.rels.get(descriptor.attrs["r:id"]);
  if (!relation) invalid();
  const state = descriptor.attrs.state ?? "visible";
  if (!SHEET_STATES.includes(state)) invalid();
  if (relation.type === REL + "/chartsheet") {
    collection.excludedChartSheets++;
    collection.excludedSheets++;
    return null;
  }
  if (relation.type !== REL + "/worksheet")
    throw new ReportImportError("UNSUPPORTED_XLSX", "Unsupported workbook sheet type");
  if (state !== "visible") {
    collection.excludedSheets++;
    return null;
  }
  return relation.target;
}

function importWorksheet(
  ctx: ImportContext,
  collection: SheetCollection,
  descriptor: XmlNode,
  target: string,
  index: number
): void {
  const { sheets } = collection;
  if (sheets.length >= L.worksheets) limit();
  // Validate relationships, but never reuse their links or payloads.
  relationships(ctx.entries, target);
  const inspected = inspectSheet(
    parseXml(ctx.entries.get(target)),
    {
      key: "sheet" + (sheets.length + 1),
      name: descriptor.attrs.name ?? "",
      originalIndex: index + 1,
    },
    ctx.styleCount
  );
  inspected.sheet.tableRefs = tableRanges(ctx.entries, target, inspected.sheet.tableRefs);
  collection.cellCount += inspected.sheet.cells.length;
  if (collection.cellCount > L.cells) limit();
  sheets.push(inspected.sheet);
  ctx.zip.file("xl/worksheets/sheet" + sheets.length + ".xml", inspected.xml);
}

function collectVisibleSheets(ctx: ImportContext, descriptors: XmlNode[]): SheetCollection {
  const collection: SheetCollection = { sheets: [], excludedSheets: 0, excludedChartSheets: 0, cellCount: 0 };
  for (const [i, descriptor] of descriptors.entries()) {
    const target = visibleWorksheetTarget(ctx, descriptor, collection);
    if (target !== null) importWorksheet(ctx, collection, descriptor, target, i);
  }
  if (!collection.sheets.length) throw new ReportImportError("UNSUPPORTED_XLSX", "No visible worksheets available");
  return collection;
}

function pendingImportDefinition(sheets: ImportedSheet[]): TemplateDefinition {
  const parsed = templateDefinitionSchema.safeParse({
    version: 1,
    origin: "imported",
    importReview: "pending",
    worksheets: sheets.map((sheet) => ({
      key: sheet.key,
      name: sheet.name,
      sections: [
        {
          key: "mapping",
          kind: "pending",
          anchor: { row: 1, column: 1 },
          label: "Review imported layout and map data",
        },
      ],
    })),
    bindings: [],
  });
  if (!parsed.success || parsed.data.worksheets.some((sheet, i) => sheet.name !== sheets[i].name)) invalid();
  return parsed.data;
}

function writeWorkbookParts(zip: JSZip, sheets: ImportedSheet[], styleXml?: string, themeXml?: string): void {
  const sheetTags = sheets
    .map((sheet, i) => element("sheet", { name: sheet.name, sheetId: String(i + 1), "r:id": "rId" + (i + 1) }))
    .join("");
  const workbookBody =
    element("bookViews", {}, element("workbookView", { activeTab: "0" })) + element("sheets", {}, sheetTags);
  zip.file("xl/workbook.xml", XML_HEADER + element("workbook", { xmlns: NS, "xmlns:r": REL }, workbookBody));
  const relTags = sheets.map((_, i) =>
    relationship("rId" + (i + 1), "worksheet", "worksheets/sheet" + (i + 1) + ".xml")
  );
  const types = [
    override("xl/workbook.xml", MAIN_CONTENT_TYPE),
    ...sheets.map((_, i) => override("xl/worksheets/sheet" + (i + 1) + ".xml", sheetType)),
  ];
  if (styleXml) {
    zip.file("xl/styles.xml", styleXml);
    relTags.push(relationship("rIdStyles", "styles", "styles.xml"));
    types.push(override("xl/styles.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"));
  }
  if (themeXml) {
    zip.file("xl/theme/theme1.xml", themeXml);
    relTags.push(relationship("rIdTheme", "theme", "theme/theme1.xml"));
    types.push(override("xl/theme/theme1.xml", "application/vnd.openxmlformats-officedocument.theme+xml"));
  }
  zip.file("xl/_rels/workbook.xml.rels", XML_HEADER + element("Relationships", { xmlns: PKG }, relTags.join("")));
  zip.file(
    "_rels/.rels",
    XML_HEADER + element("Relationships", { xmlns: PKG }, relationship("rId1", "officeDocument", "xl/workbook.xml"))
  );
  zip.file(
    "[Content_Types].xml",
    XML_HEADER +
      element(
        "Types",
        { xmlns: CONTENT },
        element("Default", {
          Extension: "rels",
          ContentType: "application/vnd.openxmlformats-package.relationships+xml",
        }) +
          element("Default", { Extension: "xml", ContentType: "application/xml" }) +
          types.join("")
      )
  );
}

/** Produces a NEW data-free workbook package, never a copy of the uploaded ZIP.
 * The inspection is private, contains original formulas, and is not a report artifact.
 */
export async function prepareWorkbookImport(input: Buffer): Promise<PreparedWorkbookImport> {
  const entries = readBoundedWorkbookZip(input);
  const { workbook, rels, styleCount, styleXml, themeXml } = inspectPackage(entries);
  const descriptors = children(child(workbook, "sheets") ?? workbook, "sheet");
  if (descriptors.length > L.worksheets * 2) limit();
  const zip = new JSZip();
  const { sheets, excludedSheets, excludedChartSheets } = collectVisibleSheets(
    { entries, rels, styleCount, zip },
    descriptors
  );
  const definition = pendingImportDefinition(sheets);
  writeWorkbookParts(zip, sheets, styleXml, themeXml);
  const inspection = {
    worksheets: sheets,
    excludedSheets,
    excludedChartSheets,
    styleCount,
    warnings: [...IMPORT_WARNINGS],
  };
  if (Buffer.byteLength(JSON.stringify(inspection), "utf8") > L.inventoryBytes) limit();
  const layoutBytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  if (layoutBytes.length > L.uploadBytes) limit();
  return {
    definition,
    layoutBytes,
    inspection,
    sha256: createHash("sha256").update(layoutBytes).digest("hex"),
  };
}
