/**
 * Helpers for scripts/codemods/i18n-literals-to-keys.mjs: which expressions can
 * become message parameters, how keys and parameters are named, and which
 * functions are React components or hooks (where the translation hook can be
 * injected).
 */
import { traverse } from "./i18nLiteralScan.mjs";

export const camel = (value) => value.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

// ---------------------------------------------------------------- expressions

export function isSimpleExpression(node) {
  switch (node.type) {
    case "Identifier":
    case "ThisExpression":
    case "NumericLiteral":
      return true;
    case "MemberExpression":
    case "OptionalMemberExpression":
      return (
        isSimpleExpression(node.object) &&
        (!node.computed || ["Identifier", "NumericLiteral", "StringLiteral"].includes(node.property.type))
      );
    case "CallExpression":
    case "OptionalCallExpression":
      return (
        isSimpleExpression(node.callee) &&
        node.arguments.every((arg) => isSimpleExpression(arg) || arg.type === "StringLiteral" || arg.type === "ObjectExpression" && arg.properties.every((p) => p.type === "ObjectProperty" && !p.computed && (isSimpleExpression(p.value) || p.value.type === "StringLiteral" || p.value.type === "BooleanLiteral")))
      );
    case "TSNonNullExpression":
    case "TSAsExpression":
      return isSimpleExpression(node.expression);
    case "LogicalExpression":
    case "BinaryExpression":
      return (
        (isSimpleExpression(node.left) || node.left.type === "StringLiteral") &&
        (isSimpleExpression(node.right) || node.right.type === "StringLiteral")
      );
    default:
      return false;
  }
}

const GENERIC_METHODS = new Set([
  "get",
  "at",
  "find",
  "join",
  "map",
  "trim",
  "slice",
  "toString",
  "toFixed",
  "toLocaleString",
  "toLowerCase",
  "toUpperCase",
  "padStart",
  "padEnd",
  "replace",
]);

function baseName(node) {
  switch (node.type) {
    case "Identifier":
      return node.name;
    case "MemberExpression":
    case "OptionalMemberExpression":
      return node.computed ? baseName(node.object) : node.property.name;
    case "CallExpression":
    case "OptionalCallExpression": {
      const callee = baseName(node.callee);
      const isMethod = ["MemberExpression", "OptionalMemberExpression"].includes(node.callee.type);
      if (isMethod && GENERIC_METHODS.has(callee)) return baseName(node.callee.object);
      if (/^(format|to|parse(Int|Float)|Number|String|Math$)/i.test(callee) && node.arguments[0]) return baseName(node.arguments[0]);
      return callee;
    }
    case "TSNonNullExpression":
    case "TSAsExpression":
      return baseName(node.expression);
    case "LogicalExpression":
      return baseName(node.left);
    default:
      return "value";
  }
}

export function paramName(node, used) {
  let name = baseName(node).replace(/[^A-Za-z0-9_]/g, "");
  if (name === "length") name = "count";
  if (!/^[A-Za-z_]/.test(name)) name = "value";
  let candidate = name;
  for (let i = 2; used.has(candidate); i++) candidate = `${name}${i}`;
  used.add(candidate);
  return candidate;
}

// ---------------------------------------------------------------- key naming

export function slugFor(text) {
  const words = text
    .replace(/\{[^}]*\}/g, " ")
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
  if (words.length === 0) return "text";
  const slug = words
    .map((word, index) =>
      index === 0 ? word.toLowerCase() : word[0].toUpperCase() + word.slice(1).toLowerCase()
    )
    .join("")
    .slice(0, 30);
  return /^[a-z]/.test(slug) ? slug : `t${slug}`;
}

export class KeyAllocator {
  constructor(module, english) {
    this.module = module;
    this.english = english;
    this.added = 0;
  }
  /**
   * One short key per text and module: long keys wrap lines and grow the function that calls them.
   * With a singular form it is the base of `_one`/`_other` plural keys.
   */
  allocate(text, one = null) {
    const prefix = `${this.module}.${slugFor(text)}`;
    for (let i = 1; ; i++) {
      const key = i === 1 ? prefix : `${prefix}${i}`;
      const entries = one === null ? { [key]: text } : { [`${key}_one`]: one, [`${key}_other`]: text };
      const clashes = one === null ? [`${key}_one`, `${key}_other`] : [key];
      if (clashes.some((clash) => this.english[clash] !== undefined)) continue;
      const known = Object.entries(entries).map(([name, value]) => [this.english[name], value]);
      if (known.every(([existing, value]) => existing === value)) return key;
      if (known.every(([existing]) => existing === undefined)) {
        Object.assign(this.english, entries);
        this.added += Object.keys(entries).length;
        return key;
      }
    }
  }
}

// ---------------------------------------------------------------- scopes

function functionName(fnPath) {
  const node = fnPath.node;
  if (node.id?.name) return node.id.name;
  let parent = fnPath.parentPath;
  if (parent?.isCallExpression()) parent = parent.parentPath; // memo(() => ...), forwardRef(...)
  if (parent?.isCallExpression()) parent = parent.parentPath; // memo(forwardRef(...))
  if (parent?.isVariableDeclarator() && parent.node.id.type === "Identifier") return parent.node.id.name;
  if (parent?.isExportDefaultDeclaration()) return "Default";
  return null;
}

function containsJsx(fnPath) {
  let found = false;
  fnPath.traverse({
    JSXElement(inner) {
      found = true;
      inner.stop();
    },
    JSXFragment(inner) {
      found = true;
      inner.stop();
    },
  });
  return found;
}

function callsHook(fnPath) {
  let found = false;
  fnPath.traverse({
    Function(inner) {
      inner.skip();
    },
    CallExpression(callPath) {
      const callee = callPath.node.callee;
      const name =
        callee.type === "Identifier"
          ? callee.name
          : callee.type === "MemberExpression" && !callee.computed
            ? callee.property.name
            : "";
      if (/^use[A-Z]/.test(name)) {
        found = true;
        callPath.stop();
      }
    },
  });
  return found;
}

export function makeScopeClassifier(ast) {
  const calledAsFunction = new Set();
  traverse(ast, {
    CallExpression(callPath) {
      if (callPath.node.callee.type === "Identifier") calledAsFunction.add(callPath.node.callee.name);
    },
  });
  const cache = new Map();
  return function isHookScope(fnPath) {
    if (cache.has(fnPath.node)) return cache.get(fnPath.node);
    let result = false;
    if (!fnPath.isClassMethod() && !fnPath.isObjectMethod()) {
      const name = functionName(fnPath);
      // A use* function that calls no hook may be called as a plain function
      // (tests, event code): adding a hook to it would break those callers.
      if (name && /^use[A-Z]/.test(name)) result = callsHook(fnPath);
      else if (name && /^[A-Z]/.test(name) && !calledAsFunction.has(name) && !fnPath.node.async && !fnPath.node.generator)
        result = containsJsx(fnPath);
    }
    cache.set(fnPath.node, result);
    return result;
  };
}

/** The component/hook whose hook result a literal can use, or a plain function, or null (module level). */
const DEPENDENCY_HOOKS = new Set(["useEffect", "useLayoutEffect", "useCallback", "useMemo", "useInsertionEffect"]);

/** The hook (useEffect, useCallback, useMemo, ...) this callback is passed to, if any. */
function dependencyHookName(fnPath) {
  const parent = fnPath.parentPath;
  if (!parent?.isCallExpression() || parent.node.arguments[0] !== fnPath.node) return null;
  const callee = parent.node.callee;
  const name =
    callee.type === "Identifier"
      ? callee.name
      : callee.type === "MemberExpression" && !callee.computed
        ? callee.property.name
        : "";
  return DEPENDENCY_HOOKS.has(name) ? name : null;
}

/**
 * The component/hook whose hook result a literal can use, or a plain function,
 * or null (module level, or inside useMemo). Literals inside useEffect/
 * useCallback callbacks use the plain form so dependency lists stay as they are.
 */
export function resolveScope(literalPath, isHookScope) {
  let fn = literalPath.getFunctionParent();
  const nearest = fn;
  while (fn) {
    if (isHookScope(fn)) return { kind: "hook", fn };
    const dependencyHook = dependencyHookName(fn);
    // A memoized value would keep the old language after a switch: leave it.
    if (dependencyHook === "useMemo") return null;
    if (dependencyHook) return { kind: "plain", fn: nearest };
    fn = fn.parentPath?.getFunctionParent() ?? null;
  }
  return nearest ? { kind: "plain", fn: nearest } : null;
}

// ---------------------------------------------------------------- transform

export function collectIdentifiers(ast) {
  const names = new Set();
  traverse(ast, {
    Identifier(p) {
      names.add(p.node.name);
    },
    JSXIdentifier(p) {
      names.add(p.node.name);
    },
  });
  return names;
}

export function chooseNames(identifiers, module) {
  const id = camel(module);
  const options = [
    ["t", "tNode"],
    ["mt", "mtNode"],
    ["tm", "tmNode"],
  ];
  const pair = options.find(([a, b]) => !identifiers.has(a) && !identifiers.has(b));
  const text = `${id}Text`;
  const message = `${id[0].toUpperCase()}${id.slice(1)}Message`;
  if (!pair || [text, message, `${id}Catalog`].some((name) => identifiers.has(name))) return null;
  return { t: pair[0], tNode: pair[1], text, message, catalog: `${id}Catalog` };
}

export function quote(value) {
  return JSON.stringify(value);
}

