/**
 * Full offline mode (Phase E): typed, immutable evidence for one factory
 * request a person made on a PC offline (`factory.request.v1`).
 *
 * The PC records the request as the person made it (method, path, query, body
 * and the few headers the routes read), plus every row the request changed on
 * the PC: the rows it inserted (by their local ids) and, for the rows it
 * updated or deleted, the row as it stood before. The cloud replays the request
 * through the same live route on the sync receipt's transaction
 * (server/edge/factoryRequestApply.ts): a row changed in the cloud since
 * the PC copied it is held for an Admin or Developer
 * (PHASE9_FACTORY_ROW_CHANGED), and the rows the replay creates are filed
 * against the PC's local ids so later requests naming them are translated.
 *
 * The body travels as JSON text so no other translation step rewrites it; a
 * file upload (or very large JSON) as bytes sent first and named by their hash.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TABLE = /^[a-z][a-z0-9_]{0,62}$/;
const COLUMN = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const MAX_REF = 2147483647;
const LOCAL_BASE = 1000000000;
const MAX_BODY = 2 * 1024 * 1024;

export const PHASE9_FACTORY_REQUEST_KIND = "factory.request.v1";
/** Held when a row the PC changed was also changed in the cloud since; approving replays it anyway. */
export const PHASE9_FACTORY_ROW_CHANGED_CONFLICT = "PHASE9_FACTORY_ROW_CHANGED";
/** Held every time: a request over many records at once (a merge, a bulk delete, year end). */
export const PHASE9_FACTORY_REVIEW_CONFLICT = "PHASE9_FACTORY_REVIEW_REQUIRED";
/** The cloud has no application to replay through (a server set-up fault; retried). */
export const PHASE9_FACTORY_REPLAY_APP_MISSING = "PHASE9_FACTORY_REPLAY_APP_MISSING";
/** The replayed route failed with a server error (retried by the next run). */
export const PHASE9_FACTORY_REPLAY_FAILED = "PHASE9_FACTORY_REPLAY_FAILED";
/** The request headers a replay carries (the routes read these). */
export const PHASE9_FACTORY_REPLAY_HEADERS = Object.freeze([
  "accept-language",
  "idempotency-key",
  "x-client-date",
  "x-erp-page",
  "x-factory-catalog-language",
  "x-factory-page",
  "x-idempotency-key",
]);
const METHODS = Object.freeze(["DELETE", "PATCH", "POST", "PUT"]);
const FIELDS = Object.freeze(
  [
    "actorUserId",
    "actorUsername",
    "bodyJson",
    "businessDate",
    "companyId",
    "factoryCompanyId",
    "headers",
    "localRef",
    "localRefs",
    "method",
    "path",
    "query",
    "requestId",
    "route",
    "writes",
  ].sort()
);

export class Phase9FactoryRequestRefusal extends Error {
  constructor(code) {
    super(code);
    this.name = "Phase9FactoryRequestRefusal";
  }
}

const text = (value, max) => typeof value === "string" && value.trim().length >= 1 && value.length <= max;
const ref = (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
const plainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value, list) => plainObject(value) && Object.keys(value).sort().join(",") === list.join(",");
const scalar = (value) =>
  value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value);

function refuse() {
  throw new Phase9FactoryRequestRefusal("PHASE9_FACTORY_REQUEST_EVIDENCE_INVALID");
}

function validDay(date) {
  if (typeof date !== "string" || !DAY.test(date)) return false;
  const value = new Date(date + "T00:00:00.000Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

/** The body kept as bytes (a file upload, or JSON too large for the entry), sent before the entry. */
function validBodyFile(file) {
  return (
    keys(file, ["contentType", "sha256", "size"]) &&
    text(file.contentType, 300) &&
    !/[\r\n]/.test(file.contentType) &&
    /^[0-9a-f]{64}$/.test(file.sha256) &&
    Number.isSafeInteger(file.size) &&
    file.size > 0
  );
}

/** The label numbers the PC gave out for this request: runs of its own nine-digit range. */
function validBaleNumbers(runs) {
  return (
    Array.isArray(runs) &&
    runs.length > 0 &&
    runs.length <= 1000 &&
    runs.every(
      (run) =>
        keys(run, ["count", "first"]) &&
        ref(run.first) &&
        run.first >= 100000000 &&
        Number.isSafeInteger(run.count) &&
        run.count > 0 &&
        run.first + run.count <= LOCAL_BASE
    )
  );
}

function validWrite(write) {
  if (!keys(write, ["before", "key", "op", "table"])) return false;
  if (typeof write.table !== "string" || !TABLE.test(write.table)) return false;
  if (!["I", "U", "D"].includes(write.op)) return false;
  const keyColumns = plainObject(write.key) ? Object.keys(write.key) : [];
  if (!keyColumns.length || !keyColumns.every((c) => COLUMN.test(c) && scalar(write.key[c]))) return false;
  return write.op === "I" ? write.before === null : plainObject(write.before);
}

/** What only some entries carry (a body kept as bytes, printed bale labels), so every other entry reads as it always did. */
function separateOptional(evidence) {
  const { bodyFile, baleNumbers, ...e } = evidence ?? {};
  if (bodyFile !== undefined && !validBodyFile(bodyFile)) refuse();
  if (baleNumbers !== undefined && !validBaleNumbers(baleNumbers)) refuse();
  const optional = {
    ...(bodyFile && {
      bodyFile: { contentType: bodyFile.contentType, sha256: bodyFile.sha256, size: bodyFile.size },
    }),
    ...(baleNumbers && { baleNumbers: baleNumbers.map(({ first, count }) => ({ first, count })) }),
  };
  return { optional, e };
}

/** The canonical evidence of a factory request made on a PC, or Phase9FactoryRequestRefusal. */
export function phase9FactoryRequestEnvelope(evidence) {
  const { optional, e } = separateOptional(evidence);
  if (
    !keys(e, FIELDS) ||
    typeof e.requestId !== "string" ||
    !UUID.test(e.requestId) ||
    !ref(e.companyId) ||
    !(e.factoryCompanyId === null || ref(e.factoryCompanyId)) ||
    !text(e.actorUserId, 255) ||
    !text(e.actorUsername, 255) ||
    !validDay(e.businessDate) ||
    !METHODS.includes(e.method) ||
    typeof e.route !== "string" ||
    // The offline route list (server/offline/factoryReplay/factoryOfflineRoutes.ts) is checked by the apply.
    !e.route.startsWith("/api/") ||
    e.route.length > 300 ||
    typeof e.path !== "string" ||
    !e.path.startsWith("/api/") ||
    e.path.length > 500 ||
    /[?#\s]/.test(e.path) ||
    typeof e.query !== "string" ||
    e.query.length > 2000 ||
    !plainObject(e.headers) ||
    !Object.entries(e.headers).every(
      ([name, value]) => PHASE9_FACTORY_REPLAY_HEADERS.includes(name) && text(value, 500)
    ) ||
    typeof e.bodyJson !== "string" ||
    e.bodyJson.length > MAX_BODY ||
    !ref(e.localRef) ||
    !Array.isArray(e.localRefs) ||
    e.localRefs.length > 500 ||
    !e.localRefs.every((value) => ref(value) && value >= LOCAL_BASE) ||
    new Set(e.localRefs).size !== e.localRefs.length ||
    !Array.isArray(e.writes) ||
    e.writes.length > 5000 ||
    !e.writes.every(validWrite)
  ) {
    refuse();
  }
  try {
    JSON.parse(e.bodyJson);
  } catch {
    refuse();
  }
  return {
    kind: PHASE9_FACTORY_REQUEST_KIND,
    requestId: e.requestId,
    companyId: e.companyId,
    factoryCompanyId: e.factoryCompanyId,
    actorUserId: e.actorUserId,
    actorUsername: e.actorUsername,
    businessDate: e.businessDate,
    method: e.method,
    route: e.route,
    path: e.path,
    query: e.query,
    headers: Object.fromEntries(
      Object.keys(e.headers)
        .sort()
        .map((name) => [name, e.headers[name]])
    ),
    bodyJson: e.bodyJson,
    localRef: e.localRef,
    localRefs: [...e.localRefs].sort((a, b) => a - b),
    writes: e.writes.map((w) => ({ table: w.table, op: w.op, key: w.key, before: w.before })),
    ...optional,
  };
}
