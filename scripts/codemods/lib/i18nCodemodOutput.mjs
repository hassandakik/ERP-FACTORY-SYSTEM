/**
 * Writes what the converted text of a file needs (translation hook, imports)
 * and the generated catalog module; used by i18n-literals-to-keys.mjs.
 */
import { traverse } from "./i18nLiteralScan.mjs";
import { camel, chooseNames, collectIdentifiers } from "./i18nCodemodHelpers.mjs";

/** `const { t } = useModuleTranslation(<catalog>)` declarations an earlier run left in the file. */
function existingHooks(ast, catalog) {
  const hooks = new Map(); // function node -> { pattern, properties }
  traverse(ast, {
    VariableDeclarator(declarator) {
      const { id, init } = declarator.node;
      if (id.type !== "ObjectPattern" || init?.type !== "CallExpression") return;
      if (init.callee.name !== "useModuleTranslation" || init.arguments[0]?.name !== catalog) return;
      const properties = new Map(id.properties.map((property) => [property.key?.name, property.value?.name]));
      hooks.set(declarator.getFunctionParent()?.node, { pattern: id, properties });
    },
  });
  return hooks;
}

const importFrom = (ast, from) =>
  ast.program.body.find((node) => node.type === "ImportDeclaration" && node.source.value === from && node.importKind !== "type");

/** Names for the file, reusing the ones an earlier run chose. */
export function resolveNames(ast, module) {
  const id = camel(module);
  const pascal = `${id[0].toUpperCase()}${id.slice(1)}`;
  const own = { text: `${id}Text`, message: `${pascal}Message`, catalog: `${id}Catalog` };
  const identifiers = collectIdentifiers(ast);
  const imported = Boolean(importFrom(ast, `@/i18n/catalog/${module}`));
  const hooks = existingHooks(ast, own.catalog);
  if (!imported) return { names: chooseNames(identifiers, module), hooks };
  const pairs = [...hooks.values()].map(({ properties }) => [properties.get("t"), properties.get("tNode")]);
  const t = pairs.find(([name]) => name)?.[0];
  const tNode = pairs.find(([, name]) => name)?.[1];
  for (const [first, second] of [["t", "tNode"], ["mt", "mtNode"], ["tm", "tmNode"]]) {
    if ((t && t !== first) || (tNode && tNode !== second)) continue;
    if (!t && !tNode && (identifiers.has(first) || identifiers.has(second))) continue;
    return { names: { ...own, t: first, tNode: second }, hooks };
  }
  return { names: null, hooks };
}

function hookPattern(names, wanted, previous) {
  const properties = new Map(previous?.properties ?? []);
  if (wanted.usesT) properties.set("t", names.t);
  if (wanted.usesNode) properties.set("tNode", names.tNode);
  const written = [...properties].map(([key, value]) => (key === value ? key : `${key}: ${value}`));
  return `{ ${written.join(", ")} }`;
}

/** Declares the translation hook at the top of every component that uses it. */
export function writeHooks({ out, source, names, hookScopes, hooks }) {
  for (const [node, wanted] of hookScopes) {
    const previous = hooks.get(node);
    const pattern = hookPattern(names, wanted, previous);
    if (previous) {
      out.overwrite(previous.pattern.start, previous.pattern.end, pattern);
      continue;
    }
    const declaration = `const ${pattern} = useModuleTranslation(${names.catalog});`;
    const { body } = node;
    if (body.type === "BlockStatement") {
      const directives = body.directives ?? [];
      out.appendLeft(directives.length ? directives[directives.length - 1].end : body.start + 1, `\n${declaration}`);
      continue;
    }
    const parenthesized = body.extra?.parenthesized;
    const start = parenthesized ? body.extra.parenStart : body.start;
    const end = parenthesized ? source.indexOf(")", body.end) + 1 : body.end;
    out.prependRight(start, `{\n${declaration}\nreturn `);
    out.appendLeft(end, `;\n}`);
  }
}

function addImport({ ast, out, added }, from, wanted) {
  const existing = importFrom(ast, from);
  if (!existing) {
    added.push(`import { ${wanted.join(", ")} } from "${from}";`);
    return;
  }
  const present = new Set(existing.specifiers.map((specifier) => specifier.local.name));
  const missing = wanted.filter((name) => !present.has(name));
  if (missing.length) out.appendLeft(existing.specifiers[existing.specifiers.length - 1].end, `, ${missing.join(", ")}`);
}

export function writeImports({ ast, out, module, names, usesHook, usesText, usesMessage }) {
  const added = [];
  const context = { ast, out, added };
  if (usesHook) addImport(context, "@/i18n/moduleCatalog", ["useModuleTranslation"]);
  const wanted = [usesHook && names.catalog, usesText && names.text, usesMessage && names.message].filter(Boolean);
  addImport(context, `@/i18n/catalog/${module}`, wanted);
  if (!added.length) return;
  const importNodes = ast.program.body.filter((node) => node.type === "ImportDeclaration");
  const anchor = importNodes.length ? importNodes[importNodes.length - 1].end : 0;
  out.appendLeft(anchor, `${anchor ? "\n" : ""}${added.join("\n")}${anchor ? "" : "\n"}`);
}

export function catalogSource(module) {
  const id = camel(module);
  const Type = id[0].toUpperCase() + id.slice(1);
  return `/**
 * Keyed interface text for the ${module} module (generated by
 * scripts/codemods/i18n-literals-to-keys.mjs; edit the JSON files, not this one).
 */
import type { ReactNode } from "react";
import type { MessageParams } from "@shared/i18n/messageFormat";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import {
  defineModuleCatalog,
  translateModuleText,
  useModuleTranslation,
  type ModuleMessageKey,
} from "@/i18n/moduleCatalog";
import english from "./${module}.en.json";

export const ${id}Catalog = defineModuleCatalog("${module}", english, {
  ar: () => import("./${module}.ar.json"),
  fr: () => import("./${module}.fr.json"),
});

export type ${Type}MessageKey = ModuleMessageKey<Extract<keyof typeof english, string>>;

/** For code outside components (event handlers, toasts): uses the interface language at call time. */
export function ${id}Text(key: ${Type}MessageKey, params?: MessageParams): string {
  return translateModuleText(${id}Catalog, key, getInterfaceLanguage(), params);
}

/** Text in JSX built outside a component body (render helpers, column definitions); follows the language. */
export function ${Type}Message({ k, params }: { k: ${Type}MessageKey; params?: Readonly<Record<string, ReactNode>> }) {
  const { t, tNode } = useModuleTranslation(${id}Catalog);
  return params ? tNode(k, params) : t(k);
}
`;
}
