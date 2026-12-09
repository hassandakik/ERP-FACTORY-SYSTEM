/**
 * i18n-catalog-entries.mjs
 *
 * Reads every English -> Arabic/French pair held in the client translation
 * catalogs (client/src/i18n): {en, ar, fr} objects in .ts files and JSON data
 * files, nested {en:{...}, ar:{...}, fr:{...}} copy objects, "English": {ar, fr}
 * maps, and the keyed application catalogs (applicationTranslations*.ts).
 *
 * Each pair carries where its Arabic and French text is stored (a JSON path or
 * the source range of a plain string literal) so the terminology audit can
 * report and, with --write, rewrite conflicting translations.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const KEYED_CATALOGS = {
  en: ["applicationTranslations.ts", "applicationEnglishTranslations"],
  ar: ["applicationTranslations.ar.ts", "applicationArabicTranslations"],
  fr: ["applicationTranslations.fr.ts", "applicationFrenchTranslations"],
};

function propertyName(node) {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return node.text;
  return null;
}

/** A string value and, when it is a plain literal, where it is written. */
function stringValue(node, sourceFile, file) {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression?.(node)) {
    return stringValue(node.expression, sourceFile, file);
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return { text: node.text, location: { kind: "ts", file, start: node.getStart(sourceFile), end: node.end } };
  }
  if (ts.isTemplateExpression(node)) {
    let text = node.head.text;
    for (const span of node.templateSpans) text += "${" + span.expression.getText(sourceFile) + "}" + span.literal.text;
    return { text, location: null };
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = stringValue(node.left, sourceFile, file);
    const right = stringValue(node.right, sourceFile, file);
    return left && right ? { text: left.text + right.text, location: null } : null;
  }
  return null;
}

function objectProperties(node) {
  const properties = new Map();
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const name = propertyName(property.name);
    if (name != null) properties.set(name, property.initializer);
  }
  return properties;
}

function flattenStrings(node, sourceFile, file, prefix, out) {
  for (const [name, value] of objectProperties(node)) {
    if (ts.isObjectLiteralExpression(value)) flattenStrings(value, sourceFile, file, `${prefix}${name}.`, out);
    else {
      const string = stringValue(value, sourceFile, file);
      if (string) out.set(`${prefix}${name}`, string);
    }
  }
}

function collectTypeScript(directory, file, entries) {
  const absolute = path.join(directory, file);
  const sourceFile = ts.createSourceFile(absolute, fs.readFileSync(absolute, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const properties = objectProperties(node);
      const en = properties.get("en");
      const ar = properties.get("ar");
      const fr = properties.get("fr");
      if (ar && fr) {
        if (en && ts.isObjectLiteralExpression(en) && ts.isObjectLiteralExpression(ar) && ts.isObjectLiteralExpression(fr)) {
          const english = new Map();
          const arabic = new Map();
          const french = new Map();
          flattenStrings(en, sourceFile, file, "", english);
          flattenStrings(ar, sourceFile, file, "", arabic);
          flattenStrings(fr, sourceFile, file, "", french);
          for (const [key, value] of english) {
            if (!arabic.has(key) || !french.has(key)) continue;
            entries.push({ source: file, key, en: value.text, ar: arabic.get(key), fr: french.get(key) });
          }
          return;
        }
        const arabic = stringValue(ar, sourceFile, file);
        const french = stringValue(fr, sourceFile, file);
        let english = en ? stringValue(en, sourceFile, file)?.text : null;
        // "English text": { ar, fr } maps keep the English as the property name.
        if (!en && node.parent && ts.isPropertyAssignment(node.parent)) english = propertyName(node.parent.name);
        if (english != null && arabic && french) {
          entries.push({ source: file, en: english, ar: arabic, fr: french });
          return;
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

function keyedCatalog(directory, [file, exportName]) {
  const absolute = path.join(directory, file);
  const sourceFile = ts.createSourceFile(absolute, fs.readFileSync(absolute, "utf8"), ts.ScriptTarget.Latest, true);
  const values = new Map();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(sourceFile) === exportName && node.initializer) {
      let initializer = node.initializer;
      while (ts.isAsExpression(initializer) || ts.isParenthesizedExpression(initializer) || ts.isSatisfiesExpression?.(initializer)) {
        initializer = initializer.expression;
      }
      if (ts.isObjectLiteralExpression(initializer)) {
        for (const [key, value] of objectProperties(initializer)) {
          const string = stringValue(value, sourceFile, file);
          if (string) values.set(key, string);
        }
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return values;
}

function collectJson(directory, file, entries) {
  const data = JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"));
  const walk = (node, jsonPath) => {
    if (Array.isArray(node)) node.forEach((item, index) => walk(item, [...jsonPath, index]));
    else if (node && typeof node === "object") {
      if (typeof node.en === "string" && typeof node.ar === "string" && typeof node.fr === "string") {
        const at = (language) => ({ text: node[language], location: { kind: "json", file, path: [...jsonPath, language] } });
        entries.push({ source: file, en: node.en, ar: at("ar"), fr: at("fr") });
      } else for (const [key, value] of Object.entries(node)) walk(value, [...jsonPath, key]);
    }
  };
  walk(data, []);
}

/**
 * Returns [{ source, key?, en, ar: {text, location}, fr: {text, location} }] for
 * every catalog pair under `directory` (default client/src/i18n).
 */
export function collectCatalogEntries(directory) {
  const entries = [];
  const keyedFiles = new Set(Object.values(KEYED_CATALOGS).map(([file]) => file));
  for (const file of fs.readdirSync(directory).sort()) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts") || keyedFiles.has(file)) continue;
    collectTypeScript(directory, file, entries);
  }
  const dataDirectory = path.join(directory, "data");
  if (fs.existsSync(dataDirectory)) {
    for (const file of fs.readdirSync(dataDirectory).sort()) {
      if (file.endsWith(".json")) collectJson(directory, path.join("data", file), entries);
    }
  }
  if (fs.existsSync(path.join(directory, KEYED_CATALOGS.en[0]))) {
    const english = keyedCatalog(directory, KEYED_CATALOGS.en);
    const arabic = keyedCatalog(directory, KEYED_CATALOGS.ar);
    const french = keyedCatalog(directory, KEYED_CATALOGS.fr);
    for (const [key, value] of english) {
      if (arabic.has(key) && french.has(key)) {
        entries.push({ source: "applicationTranslations", key, en: value.text, ar: arabic.get(key), fr: french.get(key) });
      }
    }
  }
  return entries;
}
