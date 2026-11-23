// Extracted from ./schemaCatalog.mjs

/**
 * Parse snapshot lines into entries.
 * @param {string[]} lines
 * @returns {Array<{ kind: string, identity: string, def: any, raw: string }>}
 */
export function parseSnapshot(lines) {
  const entries = [];
  for (const line of lines) {
    if (!line || line.startsWith("#")) continue;
    const first = line.indexOf("\t");
    const second = line.indexOf("\t", first + 1);
    if (first < 0 || second < 0) throw new Error(`Malformed schema manifest line: ${line.slice(0, 120)}`);
    const raw = line.slice(second + 1);
    entries.push({ kind: line.slice(0, first), identity: line.slice(first + 1, second), def: JSON.parse(raw), raw });
  }
  return entries;
}

// PostgreSQL stores `col IN ('a','b')` on a varchar column as an array cast.
// Restoring a pg_dump re-parses the deparsed text, and the stored tree changes
// shape: the cast moves from the array onto each element. Both render forms
// mean exactly the same thing:
//
//   created from source SQL:  ARRAY['a'::character varying, 'b'::character varying]::text[]
//   restored from a dump:     ARRAY['a'::character varying::text, 'b'::character varying::text]
//
// (and, without pretty-printing, `(ARRAY['a'::character varying])::text[]` vs
// `ARRAY[('a'::character varying)::text]`). Production was created from source
// while the baseline and any restored backup carry the dump form, so comparison
// canonicalises the dump form to the source form. Only comparison uses this:
// manifests, adoption DDL and function bodies keep their exact text.
const SQL_LITERAL = String.raw`'(?:[^']|'')*'`;

const SQL_TYPE = String.raw`[a-z][a-z ]*(?:\(\d+\))?`;

const PRETTY_ELEMENT = String.raw`${SQL_LITERAL}::${SQL_TYPE}::text`;

const PLAIN_ELEMENT = String.raw`\(${SQL_LITERAL}::${SQL_TYPE}\)::text`;

const PRETTY_ARRAY = new RegExp(String.raw`ARRAY\[(${PRETTY_ELEMENT}(?:, ${PRETTY_ELEMENT})*)\]`, "g");

const PLAIN_ARRAY = new RegExp(String.raw`ARRAY\[(${PLAIN_ELEMENT}(?:, ${PLAIN_ELEMENT})*)\]`, "g");

const PRETTY_ITEM = new RegExp(String.raw`(${SQL_LITERAL}::${SQL_TYPE})::text`, "g");

const PLAIN_ITEM = new RegExp(String.raw`\((${SQL_LITERAL}::${SQL_TYPE})\)::text`, "g");

/** Rewrite dump-form cast arrays to the equivalent source form (see above). */
export function canonicalExpressions(text) {
  return text
    .replace(PRETTY_ARRAY, (_, items) => `ARRAY[${items.replace(PRETTY_ITEM, "$1")}]::text[]`)
    .replace(PLAIN_ARRAY, (_, items) => `(ARRAY[${items.replace(PLAIN_ITEM, "$1")}])::text[]`);
}

/**
 * The form of an entry that comparison looks at. Function bodies are source
 * text and compared verbatim; every other definition is expression-canonical.
 */
function comparable(entry) {
  if (entry.kind === "function") return entry;
  if (!entry.comparable) {
    const raw = canonicalExpressions(entry.raw);
    entry.comparable = raw === entry.raw ? entry : { ...entry, raw, def: JSON.parse(raw) };
  }
  return entry.comparable;
}

/**
 * Comparison key for an entry.
 *
 * Constraints and indexes are keyed by what they enforce, not by name: drizzle,
 * pg_dump and hand-written DDL name the same unique constraint differently
 * (`users_username_unique` vs `users_username_key`). The name is cosmetic; the
 * table plus definition is what the application relies on, so an equivalent
 * object under another name satisfies the expectation. Everything else is keyed
 * by its qualified name and compared by full definition.
 */
export function comparisonKey(original) {
  const entry = comparable(original);
  if (entry.kind === "constraint") {
    const table = entry.identity.slice(0, entry.identity.lastIndexOf("."));
    // NOT VALID is carried by def.validated, not by the key.
    return `constraint\t${table} :: ${entry.def.def.replace(/ NOT VALID$/, "")}`;
  }
  if (entry.kind === "index") {
    return `index\t${entry.def.table} :: ${indexShape(entry.def.def)}`;
  }
  return `${entry.kind}\t${entry.identity}`;
}

/** The comparable part of an entry once its key matched. */
function comparisonValue(original) {
  const entry = comparable(original);
  // FOREIGN KEY / CHECK constraints are enforced on every new or changed row
  // whether or not historical rows were validated. Adoption adds them NOT VALID
  // to populated tables so production history is never scanned or rewritten;
  // validation is a separate, data-reviewed operator step (reported by verify).
  if (entry.kind === "constraint") return "present";
  if (entry.kind === "index") return entry.def.valid ? "valid" : "invalid";
  return entry.raw;
}

const isNamedShape = (entry) => entry.kind === "constraint" || entry.kind === "index";

/**
 * A database object that is strictly *safer* than the expectation satisfies it,
 * and adoption never loosens it:
 *   - constraint: validated where NOT VALID is expected;
 *   - function:   PUBLIC denied EXECUTE where the baseline allows it;
 *   - table:      row-level security enabled/forced beyond the baseline;
 *   - column:     NOT NULL where the baseline allows NULL.
 * Every other field must match exactly.
 */
function isStricter(expected, actual) {
  const e = comparable(expected).def;
  const a = comparable(actual).def;
  switch (expected.kind) {
    case "function":
      return (
        e.def === a.def &&
        e.kind === a.kind &&
        e.comment === a.comment &&
        e.publicExecute !== false &&
        a.publicExecute === false
      );
    case "table":
      return (
        e.kind === a.kind &&
        e.unlogged === a.unlogged &&
        e.partitionKey === a.partitionKey &&
        e.comment === a.comment &&
        (a.rls || !e.rls) &&
        (a.forceRls || !e.forceRls)
      );
    case "column":
      return (
        e.type === a.type &&
        e.default === a.default &&
        e.identity === a.identity &&
        e.generated === a.generated &&
        e.collation === a.collation &&
        e.comment === a.comment &&
        !e.notNull &&
        a.notNull
      );
    default:
      return false;
  }
}

/** `CREATE UNIQUE INDEX name ON public.t USING btree (a)` -> `UNIQUE USING btree (a)`. */
export function indexShape(def) {
  const match = /^CREATE (UNIQUE )?INDEX \S+ ON (?:ONLY )?\S+ (.*)$/s.exec(def);
  return match ? `${match[1] ?? ""}${match[2]}` : def;
}

/**
 * Compare an expected schema (a manifest) with an actual database snapshot.
 *
 * - missing: expected objects with no equivalent in the database;
 * - changed: objects present under the same key with a different definition;
 * - extra:   objects in the database the manifest does not describe (legacy
 *            tables, archives, extra indexes). Extras are reported, never removed.
 *
 * A constraint expected as validated is satisfied by a NOT VALID equivalent only
 * as a `changed` entry, so it is surfaced rather than silently accepted.
 *
 * @param {string[]} expectedLines
 * @param {string[]} actualLines
 */
export function compareSnapshots(expectedLines, actualLines) {
  const expected = new Map(parseSnapshot(expectedLines).map((e) => [comparisonKey(e), e]));
  const actual = new Map(parseSnapshot(actualLines).map((e) => [comparisonKey(e), e]));
  const missing = [];
  const changed = [];
  const extra = [];
  for (const [key, entry] of expected) {
    const other = actual.get(key);
    if (!other) missing.push(entry);
    else if (comparisonValue(other) !== comparisonValue(entry) && !isStricter(entry, other)) {
      changed.push({ key, expected: entry, actual: other });
    }
  }
  for (const [key, entry] of actual) if (!expected.has(key)) extra.push(entry);
  // A UNIQUE constraint is satisfied by an equivalent plain unique index (same
  // table, same columns, no predicate): uniqueness and FK targeting are the same.
  for (let i = missing.length - 1; i >= 0; i -= 1) {
    const entry = missing[i];
    if (entry.kind !== "constraint" || entry.def.type !== "u") continue;
    const match = /^UNIQUE (\(.*\))$/.exec(entry.def.def);
    if (!match) continue;
    const table = entry.identity.slice(0, entry.identity.lastIndexOf("."));
    if (actual.has(`index\t${table} :: UNIQUE USING btree ${match[1]}`)) missing.splice(i, 1);
  }
  // A missing constraint/index whose name is taken on the database by a
  // different definition is a changed object, not an absent one (creating it
  // would collide). The twin may also satisfy another expectation, so look it
  // up among all actual objects, not only the extras.
  const actualByName = new Map();
  for (const entry of actual.values())
    if (isNamedShape(entry)) actualByName.set(`${entry.kind}\t${entry.identity}`, entry);
  for (let i = missing.length - 1; i >= 0; i -= 1) {
    const entry = missing[i];
    if (!isNamedShape(entry)) continue;
    const twin = actualByName.get(`${entry.kind}\t${entry.identity}`);
    if (!twin) continue;
    missing.splice(i, 1);
    const extraIndex = extra.indexOf(twin);
    if (extraIndex >= 0) extra.splice(extraIndex, 1);
    changed.push({ key: comparisonKey(entry), expected: entry, actual: twin });
  }
  // A UNIQUE constraint is satisfied by an equivalent plain unique index (same
  // table, same columns, no predicate): uniqueness and FK targeting are the same.
  for (let i = missing.length - 1; i >= 0; i -= 1) {
    const entry = missing[i];
    if (entry.kind !== "constraint" || entry.def.type !== "u") continue;
    const match = /^UNIQUE (\(.*\))$/.exec(entry.def.def);
    if (!match) continue;
    const table = entry.identity.slice(0, entry.identity.lastIndexOf("."));
    if (actual.has(`index\t${table} :: UNIQUE USING btree ${match[1]}`)) missing.splice(i, 1);
  }
  const byKey = (a, b) => comparisonKey(a).localeCompare(comparisonKey(b));
  return {
    missing: missing.sort(byKey),
    changed: changed.sort((a, b) => a.key.localeCompare(b.key)),
    extra: extra.sort(byKey),
  };
}
