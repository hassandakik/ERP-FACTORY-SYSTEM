#!/usr/bin/env node
/**
 * Server message-code codemod (system audit 2026-12-09 item 3.2): turns the
 * most common English-only error bodies into coded ones from the catalogue in
 * shared/i18n/serverMessages.ts. The English `message` is unchanged; a `code`
 * is added so the browser can show the text in the user's language.
 *
 *   node scripts/codemods/server-message-codes.mjs [--dry-run]
 *
 * Rewrites `.json({ message: "Proforma not found" })` (any spacing) to
 * `.json(apiError("PROFORMA_NOT_FOUND"))` and
 * `new HttpError(400, "Factory company required")` to
 * `HttpError.coded(400, "FACTORY_COMPANY_REQUIRED")` in server/**, and
 * `{ message: "Invalid request data", field }` to
 * `{ ...apiError("REQUEST_VALIDATION_FAILED"), field }`.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const CODES = {
  "Proforma not found": "PROFORMA_NOT_FOUND",
  "Factory company required": "FACTORY_COMPANY_REQUIRED",
  "Invalid location ID": "INVALID_LOCATION_ID",
  "Admin or Owner required": "ADMIN_OR_OWNER_REQUIRED",
  "Not authenticated": "NOT_AUTHENTICATED",
  Unauthorized: "AUTH_REQUIRED",
  Forbidden: "ROLE_FORBIDDEN",
};
const IMPORT = 'import { apiError } from "@shared/i18n/serverMessages";';

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "i18n") walk(full, out);
    } else if (entry.name.endsWith(".ts") && !/\.(test|spec)\.ts$|\.d\.ts$/.test(entry.name)) out.push(full);
  }
  return out;
}

function addImport(source, statement) {
  if (source.includes(statement)) return source;
  const imports = [...source.matchAll(/^import[\s\S]*?from\s+["'][^"']+["'];?[ \t]*$/gm)];
  if (!imports.length) return `${statement}\n${source}`;
  const last = imports[imports.length - 1];
  const at = last.index + last[0].length;
  return `${source.slice(0, at)}\n${statement}${source.slice(at)}`;
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const messages = Object.keys(CODES).map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const jsonBody = new RegExp(`\\.json\\(\\s*\\{\\s*message\\s*:\\s*"(${messages.join("|")})"\\s*,?\\s*\\}\\s*\\)`, "g");
  const httpError = new RegExp(`new HttpError\\((\\d{3}),\\s*"(${messages.join("|")})"\\)`, "g");
  // `{ message: "Invalid request data", field }` keeps its field next to the code.
  const validationWithField = /\.json\(\{\s*message\s*:\s*"Invalid request data"\s*,\s*field\s*:/g;
  const changed = [];
  let sites = 0;
  for (const file of walk(path.join(ROOT, "server"))) {
    const source = fs.readFileSync(file, "utf8");
    let count = 0;
    let next = source.replace(jsonBody, (_m, message) => {
      count += 1;
      return `.json(apiError("${CODES[message]}"))`;
    });
    next = next.replace(validationWithField, () => {
      count += 1;
      return `.json({ ...apiError("REQUEST_VALIDATION_FAILED"), field:`;
    });
    const usesApiError = count > 0;
    next = next.replace(httpError, (_m, status, message) => {
      count += 1;
      return `HttpError.coded(${status}, "${CODES[message]}")`;
    });
    if (!count) continue;
    if (usesApiError) next = addImport(next, IMPORT);
    sites += count;
    changed.push(path.relative(ROOT, file));
    if (!dryRun) fs.writeFileSync(file, next);
  }
  console.log(JSON.stringify({ files: changed.length, sites }, null, 2));
  console.log(changed.join("\n"));
}

main();
