/**
 * Counts shared `<Button>` elements (and the shared export buttons) whose className restyles the button instead
 * of using its `variant` and `size`: own corners, shadow, palette fill, capitals,
 * or a standard text-button height. Layout classes (width, margin, gap, order)
 * are fine, and so are dense heights below h-8, touch heights from h-12 up, and
 * round (`rounded-full`) icon or avatar buttons.
 *
 * Used by scripts/audit-ui-unification-ratchet.mjs (check button-style-override).
 */
import ts from "typescript";

const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const RESTYLE = new RegExp(
  `^(?:rounded(?:-(?!full$).*)?|shadow(?:-(?!none$).*)?|uppercase|(?:bg|from|via|to)-(?:${PALETTE})-\\d+(?:/.*)?)$`
);
const TEXT_BUTTON_HEIGHT = /^h-(?:8|9|10|11)$/;
/** The shared button and the shared components that render one from the same props. */
const BUTTON_TAGS = new Set(["Button", "ReportExportMenu", "RowsExportMenu", "ExportButton"]);
const FIXED_WIDTH = /^(?:w-\d+|size-\d+)$/;

/** The utility without its variants: `dark:hover:bg-blue-500` is `bg-blue-500`. */
function utilityOf(token) {
  return token.replace(/^(?:[a-z0-9-]+(?:\[[^\]]*\])?:)+/, "").replace(/^!|!$/g, "");
}

function classTokens(attribute) {
  const tokens = [];
  const visit = (node) => {
    // The operand of a comparison (`tab === "all"`) is a value, not a class.
    if (
      ts.isBinaryExpression(node) &&
      [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(
        node.operatorToken.kind
      )
    )
      return;
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node))
      tokens.push(...node.text.split(/\s+/).filter(Boolean));
    ts.forEachChild(node, visit);
  };
  if (attribute.initializer) visit(attribute.initializer);
  return tokens;
}

function attributeOf(element, name) {
  return element.attributes.properties.find(
    (property) => ts.isJsxAttribute(property) && property.name.getText() === name
  );
}

function restylesButton(element) {
  const className = attributeOf(element, "className");
  if (!className) return false;
  const utilities = classTokens(className).map(utilityOf);
  if (utilities.some((utility) => RESTYLE.test(utility))) return true;
  const isIcon =
    /icon/.test(attributeOf(element, "size")?.getText() ?? "") || utilities.some((utility) => FIXED_WIDTH.test(utility));
  return !isIcon && utilities.some((utility) => TEXT_BUTTON_HEIGHT.test(utility));
}

export function countButtonStyleOverrides(source, relativePath = "source.tsx") {
  if (!/<(?:Button|ReportExportMenu|RowsExportMenu|ExportButton)[\s>]/.test(source)) return 0;
  const file = ts.createSourceFile(relativePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let hits = 0;
  const visit = (node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      BUTTON_TAGS.has(node.tagName.getText()) &&
      restylesButton(node)
    )
      hits += 1;
    ts.forEachChild(node, visit);
  };
  visit(file);
  return hits;
}
