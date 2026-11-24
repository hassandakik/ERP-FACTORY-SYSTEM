import path from "node:path";
import { CONTENT, DRAW, NS, PKG, REL, XML_HEADER, child, children, element, formatTree, parseXml } from "./importXml";
import { invalid, unsafe } from "./importLimits";

export interface Relationship {
  type: string;
  target: string;
  external: boolean;
}
export function relationships(entries: Map<string, Buffer>, part: string): Map<string, Relationship> {
  const relPath = part
    ? path.posix.join(path.posix.dirname(part), "_rels", path.posix.basename(part) + ".rels")
    : "_rels/.rels";
  const data = entries.get(relPath);
  if (!data) return new Map();
  const root = parseXml(data);
  if (root.uri !== PKG || root.name !== "Relationships") invalid();
  const result = new Map<string, Relationship>();
  for (const node of children(root, "Relationship")) {
    const { Id, Type, Target, TargetMode } = node.attrs;
    if (!Id || !Type || !Target || result.has(Id)) invalid();
    const external = TargetMode === "External";
    if (external && Type !== REL + "/hyperlink") unsafe();
    if (!external && (/[\\%?#:]/.test(Target) || Target.startsWith("//"))) unsafe();
    const target = external
      ? ""
      : path.posix.normalize(
          Target.startsWith("/") ? Target.slice(1) : path.posix.join(path.posix.dirname(part), Target)
        );
    if (!external && (target.startsWith("../") || !entries.has(target))) invalid();
    result.set(Id, { type: Type, target, external });
  }
  return result;
}
export function inspectPackage(entries: Map<string, Buffer>) {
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
      (node) =>
        node.attrs.PartName === "/xl/workbook.xml" &&
        node.attrs.ContentType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"
    )
  )
    invalid();
  const rootRels = relationships(entries, "");
  if (![...rootRels.values()].some((r) => r.type === REL + "/officeDocument" && r.target === "xl/workbook.xml"))
    invalid();
  const workbook = parseXml(entries.get("xl/workbook.xml"));
  if (workbook.uri !== NS || workbook.name !== "workbook") invalid();
  const rels = relationships(entries, "xl/workbook.xml");
  const find = (type: string) => [...rels.values()].find((r) => r.type === REL + "/" + type)?.target;
  const stylePath = find("styles");
  const themePath = find("theme");
  let styleCount = 1;
  let styleXml: string | undefined;
  let themeXml: string | undefined;
  if (stylePath) {
    const styles = parseXml(entries.get(stylePath));
    if (styles.uri !== NS || styles.name !== "styleSheet") invalid();
    styleCount = children(child(styles, "cellXfs") ?? styles, "xf").length;
    if (!styleCount) invalid();
    const allowed = new Set([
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
    styleXml =
      XML_HEADER +
      element(
        "styleSheet",
        { xmlns: NS },
        styles.children
          .filter((n) => allowed.has(n.name))
          .map((n) => formatTree(n, NS))
          .join("")
      );
  }
  if (themePath) {
    const theme = parseXml(entries.get(themePath));
    if (theme.uri !== DRAW || theme.name !== "theme") invalid();
    themeXml = XML_HEADER + formatTree(theme, DRAW, true);
  }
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
