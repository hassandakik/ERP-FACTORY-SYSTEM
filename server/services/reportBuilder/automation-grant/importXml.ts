import { SaxesParser, type SaxesTagNS } from "saxes";
import { TextDecoder } from "node:util";
import { REPORT_IMPORT_LIMITS as L, invalid, limit, unsafe } from "../importLimits";

export const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
export const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
export const DRAW = "http://schemas.openxmlformats.org/drawingml/2006/main";
export const CONTENT = "http://schemas.openxmlformats.org/package/2006/content-types";
export interface XmlNode {
  name: string;
  uri: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}
export function parseXml(data: Buffer | undefined): XmlNode {
  if (!data) return invalid();
  let xml: string;
  try {
    xml = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return invalid();
  }
  const parser = new SaxesParser({ xmlns: true });
  const stack: XmlNode[] = [];
  let root: XmlNode | undefined;
  let count = 0;
  parser.on("doctype", unsafe);
  parser.on("error", invalid);
  parser.on("opentag", (tag: SaxesTagNS) => {
    if (++count > L.xmlNodes || stack.length >= L.xmlDepth) limit();
    const attrs: Record<string, string> = Object.create(null);
    for (const attr of Object.values(tag.attributes)) {
      if (!attr.uri) attrs[attr.local] = attr.value;
      else if (attr.uri === REL) attrs["r:" + attr.local] = attr.value;
    }
    const node: XmlNode = { name: tag.local, uri: tag.uri, attrs, children: [], text: "" };
    if (stack.length) stack[stack.length - 1].children.push(node);
    else root = node;
    stack.push(node);
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  const append = (value: string) => {
    if (stack.length) stack[stack.length - 1].text += value;
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.write(xml).close();
  if (!root || stack.length) return invalid();
  return root;
}
export function children(node: XmlNode, name: string, uri = node.uri): XmlNode[] {
  return node.children.filter((child) => child.name === name && child.uri === uri);
}
export function child(node: XmlNode, name: string, uri = node.uri): XmlNode | undefined {
  return children(node, name, uri)[0];
}
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
export function element(name: string, attrs: Record<string, string>, body = ""): string {
  const a = Object.entries(attrs)
    .map(([key, value]) => " " + key + '="' + escapeXml(value) + '"')
    .join("");
  return body ? "<" + name + a + ">" + body + "</" + name + ">" : "<" + name + a + "/>";
}
export function pick(node: XmlNode, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.filter((key) => node.attrs[key] !== undefined).map((key) => [key, node.attrs[key]]));
}
/** Preserve standard formatting trees, not extension payloads, links or foreign namespaces. */
export function formatTree(node: XmlNode, uri: string, root = false): string {
  if (node.uri !== uri || ["extLst", "hlinkClick", "hlinkHover", "blip", "oleObj"].includes(node.name)) return "";
  const attrs = Object.fromEntries(Object.entries(node.attrs).filter(([key]) => !key.includes(":")));
  if (root) attrs.xmlns = uri;
  // Styles and theme trees use attributes, not free-form text nodes.
  return element(node.name, attrs, node.children.map((item) => formatTree(item, uri)).join(""));
}
export const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
