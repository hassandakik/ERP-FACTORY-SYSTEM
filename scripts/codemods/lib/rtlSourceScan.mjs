/**
 * Finds class-list strings in client source and rewrites physical Tailwind
 * utilities to logical ones (rtlUtilities.mjs). Also finds lucide direction
 * icons (chevrons/arrows) that should mirror in right-to-left languages.
 */
import { parseSource, traverse } from "./i18nLiteralScan.mjs";
import { convertClassList, countPhysicalTokens } from "./rtlUtilities.mjs";

/** JSX attributes whose strings are never class lists. */
const NON_CLASS_ATTRIBUTES = /^(data-|aria-|id$|key$|value$|href$|src$|type$|name$|role$|htmlFor$|to$|placeholder$|title$|alt$|label$)/;

export const DIRECTIONAL_ICONS = new Set([
  "ChevronLeft",
  "ChevronRight",
  "ChevronsLeft",
  "ChevronsRight",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeftCircle",
  "ArrowRightCircle",
  "ArrowBigLeft",
  "ArrowBigRight",
  "MoveLeft",
  "MoveRight",
  "ChevronLeftIcon",
  "ChevronRightIcon",
  "ArrowLeftIcon",
  "ArrowRightIcon",
]);

export const MIRROR_CLASS = "rtl:-scale-x-100";

function isSkippedString(path) {
  const parent = path.parentPath;
  if (!parent) return true;
  if (parent.isImportDeclaration() || parent.isExportAllDeclaration() || parent.isExportNamedDeclaration())
    return true;
  if (parent.isTSLiteralType() || parent.isTSEnumMember()) return true;
  if (parent.isObjectProperty() && parent.node.key === path.node) return true;
  if (parent.isJSXAttribute()) {
    const name = parent.node.name.type === "JSXIdentifier" ? parent.node.name.name : "";
    if (NON_CLASS_ATTRIBUTES.test(name)) return true;
  }
  const attribute = path.findParent((p) => p.isJSXAttribute());
  if (attribute) {
    const name = attribute.node.name.type === "JSXIdentifier" ? attribute.node.name.name : "";
    if (NON_CLASS_ATTRIBUTES.test(name)) return true;
  }
  if (parent.isCallExpression()) {
    const callee = parent.node.callee;
    const name = callee.type === "MemberExpression" && !callee.computed ? callee.property.name : "";
    if (/^(querySelector|querySelectorAll|closest|matches|getElementById)$/.test(name)) return true;
  }
  return false;
}

/**
 * The edits for one file: [{ start, end, text }] plus counts. Template
 * literal parts are only rewritten between whitespace, so a token glued to an
 * interpolation (`ml-${size}`) is never touched.
 */
export function planRtlEdits(source, filename) {
  const ast = parseSource(source, filename);
  const edits = [];
  let physical = 0;
  let converted = 0;
  const visitString = (path, start, end, raw, glued) => {
    if (isSkippedString(path)) return;
    const leading = glued.before ? raw.match(/^\S*/)[0] : "";
    const trailing = glued.after ? raw.match(/\S*$/)[0] : "";
    const middle = raw.slice(leading.length, raw.length - trailing.length);
    if (leading.length + trailing.length > raw.length) return;
    physical += countPhysicalTokens(middle);
    const { value, changed } = convertClassList(middle);
    if (!changed) return;
    converted += changed;
    edits.push({ start: start + leading.length, end: end - trailing.length, text: value });
  };
  traverse(ast, {
    StringLiteral(path) {
      const { start, end, extra } = path.node;
      const raw = extra?.raw ?? JSON.stringify(path.node.value);
      if (raw.includes("\\")) return;
      visitString(path, start + 1, end - 1, raw.slice(1, -1), { before: false, after: false });
    },
    TemplateLiteral(path) {
      const quasis = path.node.quasis;
      quasis.forEach((quasi, index) => {
        const raw = quasi.value.raw;
        if (raw.includes("\\") || !raw.trim()) return;
        visitString(path, quasi.start, quasi.end, raw, {
          before: index > 0 && !/^\s/.test(raw),
          after: index < quasis.length - 1 && !/\s$/.test(raw),
        });
      });
    },
  });
  return { ast, edits, physical, converted };
}

/** Count of physical utility tokens still in a file. */
export function countPhysicalUtilities(source, filename) {
  return planRtlEdits(source, filename).physical;
}
