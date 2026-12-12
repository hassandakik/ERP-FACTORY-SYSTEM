import path from "node:path";
import {
  CONTENT,
  DRAW,
  NS,
  PKG,
  REL,
  XML_HEADER,
  child,
  children,
  element,
  formatTree,
  parseXml,
  type XmlNode,
} from "./importXml";
import { invalid, unsafe } from "../importLimits";

export interface Relationship {
  type: string;
  target: string;
  external: boolean;
}
function relationshipsPath(part: string): string {
  return part ? path.posix.join(path.posix.dirname(part), "_rels", path.posix.basename(part) + ".rels") : "_rels/.rels";
}

/** Internal targets must stay inside the package and resolve to an existing part. */
function internalRelationshipTarget(entries: Map<string, Buffer>, part: string, Target: string): string {
  if (/[\\%?#:]/.test(Target) || Target.startsWith("//")) unsafe();
  const target = path.posix.normalize(
    Target.startsWith("/") ? Target.slice(1) : path.posix.join(path.posix.dirname(part), Target)
  );
  if (target.startsWith("../") || !entries.has(target)) invalid();
  return target;
}

function readRelationship(
  node: XmlNode,
  entries: Map<string, Buffer>,
  part: string,
  seen: Map<string, Relationship>
): [string, Relationship] {
  const { Id, Type, Target, TargetMode } = node.attrs;
  if (!Id || !Type || !Target || seen.has(Id)) invalid();
  const external = TargetMode === "External";
  if (external && Type !== REL + "/hyperlink") unsafe();
  const target = external ? "" : internalRelationshipTarget(entries, part, Target);
  return [Id, { type: Type, target, external }];
}

export function relationships(entries: Map<string, Buffer>, part: string): Map<string, Relationship> {
  const data = entries.get(relationshipsPath(part));
  if (!data) return new Map();
  const root = parseXml(data);
  if (root.uri !== PKG || root.name !== "Relationships") invalid();
  const result = new Map<string, Relationship>();
  for (const node of children(root, "Relationship")) result.set(...readRelationship(node, entries, part, result));
  return result;
}

const MAIN_WORKBOOK_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";

function assertSafeContentTypes(entries: Map<string, Buffer>): void {
  const content = parseXml(entries.get("[Content_Types].xml"));
  if (content.uri !== CONTENT || content.name !== "Types") invalid();
  const overrides = children(content, "Override");
  if (
    [...overrides, ...children(content, "Default")].some((node) =>
      /macroenabled|vba|activex|oleobject|externalLink|connections|querytable/i.test(node.attrs.ContentType ?? "")
    )
  )
    unsafe();
  if (
    !overrides.some(
      (node) => node.attrs.PartName === "/xl/workbook.xml" && node.attrs.ContentType === MAIN_WORKBOOK_CONTENT_TYPE
    )
  )
    invalid();
}

const ALLOWED_STYLE_PARTS = new Set([
  "numFmts",
  "fonts",
  "fills",
  "borders",
  "cellStyleXfs",
  "cellXfs",
  "cellStyles",
  "dxfs",
  "tableStyles",
  "colors",
]);

function readWorkbookStyles(entries: Map<string, Buffer>, stylePath: string | undefined) {
  if (!stylePath) return { styleCount: 1, styleXml: undefined };
  const styles = parseXml(entries.get(stylePath));
  if (styles.uri !== NS || styles.name !== "styleSheet") invalid();
  const styleCount = children(child(styles, "cellXfs") ?? styles, "xf").length;
  if (!styleCount) invalid();
  const styleXml =
    XML_HEADER +
    element(
      "styleSheet",
      { xmlns: NS },
      styles.children
        .filter((n) => ALLOWED_STYLE_PARTS.has(n.name))
        .map((n) => formatTree(n, NS))
        .join("")
    );
  return { styleCount, styleXml };
}

function readWorkbookTheme(entries: Map<string, Buffer>, themePath: string | undefined): string | undefined {
  if (!themePath) return undefined;
  const theme = parseXml(entries.get(themePath));
  if (theme.uri !== DRAW || theme.name !== "theme") invalid();
  return XML_HEADER + formatTree(theme, DRAW, true);
}

export function inspectPackage(entries: Map<string, Buffer>) {
  assertSafeContentTypes(entries);
  const rootRels = relationships(entries, "");
  if (![...rootRels.values()].some((r) => r.type === REL + "/officeDocument" && r.target === "xl/workbook.xml"))
    invalid();
  const workbook = parseXml(entries.get("xl/workbook.xml"));
  if (workbook.uri !== NS || workbook.name !== "workbook") invalid();
  const rels = relationships(entries, "xl/workbook.xml");
  const find = (type: string) => [...rels.values()].find((r) => r.type === REL + "/" + type)?.target;
  const stylePath = find("styles");
  const themePath = find("theme");
  const { styleCount, styleXml } = readWorkbookStyles(entries, stylePath);
  const themeXml = readWorkbookTheme(entries, themePath);
  return { workbook, rels, styleCount, styleXml, themeXml };
}
export function tableRanges(entries: Map<string, Buffer>, sheetPart: string, ids: string[]): string[] {
  if (!ids.length) return [];
  const rels = relationships(entries, sheetPart);
  return ids.map((id) => {
    const rel = rels.get(id);
    if (!rel || rel.type !== REL + "/table") return invalid();
    const node = parseXml(entries.get(rel.target));
    if (node.uri !== NS || node.name !== "table" || !node.attrs.ref) return invalid();
    return node.attrs.ref;
  });
}
