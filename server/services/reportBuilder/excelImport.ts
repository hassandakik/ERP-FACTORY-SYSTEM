import JSZip from "jszip";
import { createHash } from "node:crypto";
import { templateDefinitionSchema, type TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { readBoundedWorkbookZip } from "./importZip";
import { inspectPackage, relationships, tableRanges } from "./importPackage";
import { inspectSheet, type ImportedSheet } from "./importSheet";
import { CONTENT, NS, PKG, REL, XML_HEADER, child, children, element, parseXml } from "./importXml";
import { REPORT_IMPORT_LIMITS as L, ReportImportError, invalid, limit } from "./importLimits";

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

/** Produces a NEW data-free workbook package, never a copy of the uploaded ZIP.
 * The inspection is private, contains original formulas, and is not a report artifact.
 */
export async function prepareWorkbookImport(input: Buffer): Promise<PreparedWorkbookImport> {
  const entries = readBoundedWorkbookZip(input);
  const { workbook, rels, styleCount, styleXml, themeXml } = inspectPackage(entries);
  const descriptors = children(child(workbook, "sheets") ?? workbook, "sheet");
  if (descriptors.length > L.worksheets * 2) limit();
  const sheets: ImportedSheet[] = [];
  const zip = new JSZip();
  let excludedSheets = 0;
  let excludedChartSheets = 0;
  let cellCount = 0;
  for (const [i, descriptor] of descriptors.entries()) {
    const relation = rels.get(descriptor.attrs["r:id"]);
    if (!relation) invalid();
    const state = descriptor.attrs.state ?? "visible";
    if (!["visible", "hidden", "veryHidden"].includes(state)) invalid();
    if (relation.type === REL + "/chartsheet") {
      excludedChartSheets++;
      excludedSheets++;
      continue;
    }
    if (relation.type !== REL + "/worksheet")
      throw new ReportImportError("UNSUPPORTED_XLSX", "Unsupported workbook sheet type");
    if (state !== "visible") {
      excludedSheets++;
      continue;
    }
    if (sheets.length >= L.worksheets) limit();
    // Validate relationships, but never reuse their links or payloads.
    relationships(entries, relation.target);
    const inspected = inspectSheet(
      parseXml(entries.get(relation.target)),
      {
        key: "sheet" + (sheets.length + 1),
        name: descriptor.attrs.name ?? "",
        originalIndex: i + 1,
      },
      styleCount
    );
    inspected.sheet.tableRefs = tableRanges(entries, relation.target, inspected.sheet.tableRefs);
    cellCount += inspected.sheet.cells.length;
    if (cellCount > L.cells) limit();
    sheets.push(inspected.sheet);
    zip.file("xl/worksheets/sheet" + sheets.length + ".xml", inspected.xml);
  }
  if (!sheets.length) throw new ReportImportError("UNSUPPORTED_XLSX", "No visible worksheets available");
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
    override("xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"),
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
  const inspection = {
    worksheets: sheets,
    excludedSheets,
    excludedChartSheets,
    styleCount,
    warnings: [
      "ALL_CELL_CONTENT_REMOVED",
      "REVIEW_FORMULAS_AND_CONDITIONAL_RULES",
      "REVIEW_LAYOUT_AND_STYLE_TEXT",
      "OBJECTS_AND_EXTENSIONS_NOT_COPIED",
      "TABLE_REGIONS_REQUIRE_MAPPING",
    ],
  };
  if (Buffer.byteLength(JSON.stringify(inspection), "utf8") > L.inventoryBytes) limit();
  const layoutBytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  if (layoutBytes.length > L.uploadBytes) limit();
  return {
    definition: parsed.data,
    layoutBytes,
    inspection,
    sha256: createHash("sha256").update(layoutBytes).digest("hex"),
  };
}
