import type { StylePatch } from "@shared/reportBuilder/worksheetFormatting";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { NS, XML_HEADER, child, children, element, formatTree, parseXml, type XmlNode } from "./importXml";

const MAX_STYLES = 4096;
const formats = {
  general: 0,
  integer: 3,
  decimal: "0.###############",
  decimal2: 4,
  decimal3: "#,##0.000",
  percent2: 10,
  date: "dd/mm/yyyy",
  text: 49,
} as const;
const node = (name: string, attrs: Record<string, string> = {}, children: XmlNode[] = []): XmlNode => ({
  name,
  uri: NS,
  attrs,
  children,
  text: "",
});
const argb = (color: string) => "FF" + color.slice(1);
const fail = (): never => {
  throw new WorksheetLayoutError("FORMAT_CONFIG", "Invalid source style definition");
};

const DEFAULT_STYLES =
  '<styleSheet xmlns="' +
  NS +
  '">' +
  '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const flag = (value: boolean) => (value ? "1" : "0");
function replaceChild(parent: XmlNode, name: string, value: XmlNode): void {
  const i = parent.children.findIndex((n) => n.name === name && n.uri === NS);
  if (i < 0) parent.children.push(value);
  else parent.children[i] = value;
}
const hasFontPatch = (patch: Partial<StylePatch>) =>
  patch.fontColor !== undefined ||
  patch.bold !== undefined ||
  patch.italic !== undefined ||
  patch.fontSize !== undefined;
function applyAlignmentPatch(xf: XmlNode, patch: Partial<StylePatch>): void {
  if (patch.horizontal === undefined && patch.vertical === undefined && patch.wrapText === undefined) return;
  const alignment = structuredClone(child(xf, "alignment") ?? node("alignment"));
  if (patch.horizontal !== undefined) alignment.attrs.horizontal = patch.horizontal;
  if (patch.vertical !== undefined) alignment.attrs.vertical = patch.vertical;
  if (patch.wrapText !== undefined) alignment.attrs.wrapText = flag(patch.wrapText);
  replaceChild(xf, "alignment", alignment);
  // OOXML alignment precedes protection/extLst in a cell XF.
  xf.children.sort((a, b) => (a.name === "alignment" ? -1 : b.name === "alignment" ? 1 : 0));
  xf.attrs.applyAlignment = "1";
}

export class StyleRegistry {
  private readonly root: XmlNode;
  private readonly cache = new Map<string, number>();
  private readonly originalCount: number;
  private readonly indexes = new Map<XmlNode, Map<string, number>>();
  constructor(xml?: string) {
    this.root = parseXml(Buffer.from(xml ?? DEFAULT_STYLES));
    if (this.root.name !== "styleSheet" || this.root.uri !== NS) fail();
    this.originalCount = this.collection("cellXfs").children.length;
    if (!this.originalCount || this.originalCount > MAX_STYLES) fail();
  }
  private collection(name: string): XmlNode {
    const entry = child(this.root, name);
    if (!entry) return fail();
    return entry;
  }
  private append(collection: XmlNode, item: XmlNode): number {
    let index = this.indexes.get(collection);
    if (!index) {
      index = new Map(collection.children.map((n, i) => [formatTree(n, NS), i]));
      this.indexes.set(collection, index);
    }
    const serialized = formatTree(item, NS);
    const existing = index.get(serialized);
    if (existing !== undefined) return existing;
    if (collection.children.length >= MAX_STYLES)
      throw new WorksheetLayoutError("FORMAT_LIMIT", "Too many style variants");
    collection.children.push(item);
    collection.attrs.count = String(collection.children.length);
    const next = collection.children.length - 1;
    index.set(serialized, next);
    return next;
  }
  private formatId(value: NonNullable<StylePatch["numberFormat"]>): number {
    const format = formats[value];
    if (typeof format === "number") return format;
    let list = child(this.root, "numFmts");
    if (!list) {
      list = node("numFmts", { count: "0" });
      this.root.children.unshift(list);
    }
    const existing = children(list, "numFmt").find((n) => n.attrs.formatCode === format);
    if (existing) return Number(existing.attrs.numFmtId);
    const used = new Set(list.children.map((n) => Number(n.attrs.numFmtId)));
    let id = 164;
    while (used.has(id)) id++;
    if (id > 65535) fail();
    this.append(list, node("numFmt", { numFmtId: String(id), formatCode: format }));
    return id;
  }
  variant(baseId: number, patch: Partial<StylePatch>): number {
    if (!Number.isSafeInteger(baseId) || baseId < 0 || baseId >= this.originalCount) fail();
    if (!Object.keys(patch).length) return baseId;
    const key = baseId + ":" + JSON.stringify(patch);
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    const list = this.collection("cellXfs");
    const xf = structuredClone(list.children[baseId]);
    // Order matters: each collection appends in this sequence, which fixes the generated ids.
    this.applyFontPatch(xf, patch);
    this.applyFillPatch(xf, patch);
    this.applyBorderPatch(xf, patch);
    applyAlignmentPatch(xf, patch);
    if (patch.numberFormat) {
      xf.attrs.numFmtId = String(this.formatId(patch.numberFormat));
      xf.attrs.applyNumberFormat = "1";
    }
    const id = this.append(list, xf);
    this.cache.set(key, id);
    return id;
  }
  private applyFontPatch(xf: XmlNode, patch: Partial<StylePatch>): void {
    if (!hasFontPatch(patch)) return;
    const fonts = this.collection("fonts");
    const original = fonts.children[Number(xf.attrs.fontId ?? 0)];
    if (!original) return fail();
    const font = structuredClone(original);
    if (patch.fontColor) replaceChild(font, "color", node("color", { rgb: argb(patch.fontColor) }));
    if (patch.bold !== undefined) replaceChild(font, "b", node("b", { val: flag(patch.bold) }));
    if (patch.italic !== undefined) replaceChild(font, "i", node("i", { val: flag(patch.italic) }));
    if (patch.fontSize !== undefined) replaceChild(font, "sz", node("sz", { val: String(patch.fontSize) }));
    xf.attrs.fontId = String(this.append(fonts, font));
    xf.attrs.applyFont = "1";
  }
  private applyFillPatch(xf: XmlNode, patch: Partial<StylePatch>): void {
    if (!patch.fill) return;
    xf.attrs.fillId = String(
      this.append(
        this.collection("fills"),
        node("fill", {}, [
          node("patternFill", { patternType: "solid" }, [
            node("fgColor", { rgb: argb(patch.fill) }),
            node("bgColor", { indexed: "64" }),
          ]),
        ])
      )
    );
    xf.attrs.applyFill = "1";
  }
  private applyBorderPatch(xf: XmlNode, patch: Partial<StylePatch>): void {
    if (!patch.border) return;
    const borders = this.collection("borders");
    const original = borders.children[Number(xf.attrs.borderId ?? 0)];
    if (!original) return fail();
    const border = structuredClone(original);
    for (const side of ["left", "right", "top", "bottom"]) {
      replaceChild(
        border,
        side,
        node(side, { style: patch.border.weight }, [node("color", { rgb: argb(patch.border.color) })])
      );
    }
    xf.attrs.borderId = String(this.append(borders, border));
    xf.attrs.applyBorder = "1";
  }
  xml(): string {
    return XML_HEADER + element("styleSheet", { xmlns: NS }, this.root.children.map((n) => formatTree(n, NS)).join(""));
  }
}
