import JSZip from "jszip";
import { createHash } from "node:crypto";
import { WorksheetLayoutError, type WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import { CONTENT, NS, PKG, REL, XML_HEADER, element } from "./importXml";
import { readStyleSource, type PrivateLayoutArtifact } from "./importedStyleSource";
import { StyleRegistry } from "./styleRegistry";
import { formatWorksheet } from "./formatWorksheet";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const MAX_EXPANDED_BYTES = 48 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024;
const rel = (id: string, type: string, target: string) =>
  element("Relationship", { Id: id, Type: REL + "/" + type, Target: target });
const type = (path: string, contentType: string) =>
  element("Override", { PartName: "/" + path, ContentType: contentType });
const fail = (message: string): never => {
  throw new WorksheetLayoutError("FORMAT_CONFIG", message);
};

type StyleSource = ReturnType<typeof readStyleSource>;

function assertArtifactMatchesOrigin(plan: WorksheetPlan, artifact: PrivateLayoutArtifact | undefined): void {
  if (!plan.sheets.length) fail("No planned worksheets");
  if (plan.origin === "imported" && (!artifact || plan.importReview !== "reviewed"))
    fail("Reviewed private layout artifact required");
  if (plan.origin === "blank" && artifact) fail("Unexpected imported layout artifact");
}

/** Returns the approved source worksheet whose styles this planned sheet relocates. */
function approvedSourceSheet(sheet: WorksheetPlan["sheets"][number], source: StyleSource | undefined) {
  const config = sheet.formatting?.imported;
  const original = source && config && source.sheets.get(config.sourceSheet);
  if (source && (!config || !original || config.reviewedOmissions !== true))
    fail("Imported worksheet styles require an approved source mapping");
  if (!source && config) fail("Unexpected imported style mapping");
  return original;
}

/** Server-internal output from a validated plan and authorized, checksum-verified
 * Phase 7 layout artifact. No source worksheet values or executable formulas copied.
 */
export async function renderFormattedWorkbook(plan: WorksheetPlan, artifact?: PrivateLayoutArtifact) {
  assertArtifactMatchesOrigin(plan, artifact);
  const source = artifact && readStyleSource(artifact);
  const styles = new StyleRegistry(source?.styleXml);
  const zip = new JSZip();
  let expanded = 0;
  const add = (name: string, xml: string) => {
    expanded += Buffer.byteLength(xml, "utf8");
    if (expanded > MAX_EXPANDED_BYTES)
      throw new WorksheetLayoutError("FORMAT_LIMIT", "Formatted workbook exceeds size budget");
    zip.file(name, xml);
  };
  const overrides = [type("xl/workbook.xml", XLSX + "sheet.main+xml"), type("xl/styles.xml", XLSX + "styles+xml")];
  const relationships = [rel("rIdStyles", "styles", "styles.xml")];
  const tags: string[] = [];
  for (const [i, sheet] of plan.sheets.entries()) {
    const original = approvedSourceSheet(sheet, source);
    const path = "xl/worksheets/sheet" + (i + 1) + ".xml";
    add(path, formatWorksheet(sheet, styles, original));
    const id = "rId" + (i + 1);
    relationships.push(rel(id, "worksheet", "worksheets/sheet" + (i + 1) + ".xml"));
    overrides.push(type(path, XLSX + "worksheet+xml"));
    tags.push(element("sheet", { name: sheet.name, sheetId: String(i + 1), "r:id": id }));
  }
  add("xl/styles.xml", styles.xml());
  if (source?.themeXml) {
    add("xl/theme/theme1.xml", source.themeXml);
    relationships.push(rel("rIdTheme", "theme", "theme/theme1.xml"));
    overrides.push(type("xl/theme/theme1.xml", "application/vnd.openxmlformats-officedocument.theme+xml"));
  }
  add(
    "xl/workbook.xml",
    XML_HEADER +
      element(
        "workbook",
        { xmlns: NS, "xmlns:r": REL },
        element("bookViews", {}, element("workbookView", { activeTab: "0" })) + element("sheets", {}, tags.join(""))
      )
  );
  add("xl/_rels/workbook.xml.rels", XML_HEADER + element("Relationships", { xmlns: PKG }, relationships.join("")));
  add(
    "_rels/.rels",
    XML_HEADER + element("Relationships", { xmlns: PKG }, rel("rId1", "officeDocument", "xl/workbook.xml"))
  );
  add(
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
          overrides.join("")
      )
  );
  const bytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  if (bytes.length > MAX_OUTPUT_BYTES)
    throw new WorksheetLayoutError("FORMAT_LIMIT", "Formatted workbook exceeds file size budget");
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}
