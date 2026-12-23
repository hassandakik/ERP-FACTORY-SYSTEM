import { type IncomingStockLine, verifiedStockRowKey } from "./stockRowIdentity";
import {
  type StockMappingInput,
  type StockIndex,
  indexStock,
  historicalSource,
  trustedStock,
} from "./stockIdentityIndex";
export { type StockAliasIdentity, type IncomingStockLine, verifiedStockRowKey } from "./stockRowIdentity";
/**
 * Phase 4: deterministic, read-only stock mapping plan for Properties to ERP.
 *
 * No stock item is created until EVERY physical container/row is verified.
 * Source identity normally comes from registered Properties stock. A scoped
 * Eurogulf import can seed missing Properties identities from verified Kinshasa 3AP stock.
 * The caller inserts all creations in its existing import transaction.
 */
import { stockMatchingMessages as messages } from "./stockMatchingMessages";
import { defined } from "@shared/defined";
import {
  type StockIdentity,
  type DestinationStockCreation,
  type VerifiedStockAssignment,
  type PropertiesStockSeed,
  type DestinationStockMappingPlan,
  StockMappingError,
  normCode,
  normName,
  sizeTokens,
  normUnit,
  requireUsable,
} from "./VerifiedStockAssignment";
export {
  type StockIdentity,
  type DestinationStockCreation,
  type VerifiedStockAssignment,
  type PropertiesStockSeed,
  type DestinationStockMappingPlan,
  StockMappingError,
} from "./VerifiedStockAssignment";

export function planDestinationStockMapping(input: StockMappingInput): DestinationStockMappingPlan {
  const { sourceCompanyId, lines, allowedDestinationIds } = input;
  const allowed = new Set(allowedDestinationIds);
  if (!sourceCompanyId || !lines.length || !allowed.size) throw new StockMappingError(messages.destinationInvalid);

  const index = indexStock(input);
  const assignments: VerifiedStockAssignment[] = [];
  const creations = new Map<string, DestinationStockCreation>();
  const sourceCreations = new Map<number, PropertiesStockSeed>();
  const pendingCodes = new Map<string, number>();
  const seenRows = new Set<string>();

  function planCreation(
    line: IncomingStockLine,
    source: StockIdentity,
    conflict: (detail: string) => StockMappingError
  ) {
    const creationKey = line.destinationCompanyId + ":" + source.id;
    if (!creations.has(creationKey)) {
      // Two source codes can differ only by case; refuse a batch that would
      // create that ambiguity. Shared display names are legitimate (codes are
      // the unique identity, e.g. SP.059 and TS.020) and are allowed.
      const codeKey = line.destinationCompanyId + ":" + normCode(source.code);
      const codeOwner = pendingCodes.get(codeKey);
      if (codeOwner !== undefined && codeOwner !== source.id) {
        throw conflict("another row would create ERP code " + source.code.trim());
      }
      pendingCodes.set(codeKey, source.id);
      creations.set(creationKey, {
        key: creationKey,
        companyId: line.destinationCompanyId,
        sourceItemId: source.id,
        code: source.code,
        name: source.name,
        uom: source.uom,
      });
    }
    return creationKey;
  }

  for (const line of lines) {
    const label = line.containerNumber + " row " + line.rowNum;
    const key = verifiedStockRowKey(line.containerNumber, line.rowNum);
    if (seenRows.has(key)) throw new StockMappingError(label + ": " + messages.rowDuplicate);
    seenRows.add(key);
    if (!allowed.has(line.destinationCompanyId) || line.destinationCompanyId === sourceCompanyId) {
      throw new StockMappingError(label + ": " + messages.destinationInvalid);
    }

    const trustedDestination = trustedStock(input, index, line, label);
    const productName = (name: string) =>
      normName(trustedDestination ? name.replace(/^\s*(?:3AP|EG)[\s_.-]+/i, "") : name);

    const row = { line, label, productName };
    const { source, sourceByCode } = resolveSource(input, index, row, trustedDestination, sourceCreations);
    const { destination, conflict } = resolveDestination(index, row, source, sourceByCode);
    const creationKey = destination ? null : planCreation(line, source, conflict);
    assignments.push({
      key,
      containerNumber: line.containerNumber,
      rowNum: line.rowNum,
      destinationCompanyId: line.destinationCompanyId,
      sourceItemId: source.id,
      destinationItemId: destination?.id ?? null,
      creationKey,
      code: source.code,
      name: source.name,
      uom: source.uom,
    });
  }

  return {
    sourceCreations: [...sourceCreations.values()],
    assignments,
    creations: [...creations.values()],
    reusedCount: assignments.filter((row) => row.destinationItemId !== null).length,
  };
}

type MappingRow = { line: IncomingStockLine; label: string; productName: (name: string) => string };

function resolveSource(
  input: StockMappingInput,
  index: StockIndex,
  row: MappingRow,
  trustedDestination: StockIdentity | null,
  sourceCreations: Map<number, PropertiesStockSeed>
) {
  const { sourceCompanyId } = input;
  const { byItemCode, byItemName } = index;
  const { line, label } = row;
  const scopedSource = historicalSource(input, index, line, label, trustedDestination);
  const sourceByCode = scopedSource ?? byItemCode(sourceCompanyId, line.barcode, label);
  const namedSource = sourceByCode ? null : byItemName(sourceCompanyId, line.itemName, label);
  let source = sourceByCode ?? (namedSource && namedSource.id > 0 ? namedSource : null);
  if (!source && trustedDestination) {
    source = resolveTrustedSource(input, index, row, trustedDestination, sourceCreations);
  }
  if (!source) throw new StockMappingError(label + ": " + messages.sourceNotFound);
  verifySource(row, source, trustedDestination, sourceCreations);
  return { source, sourceByCode };
}

function verifySource(
  row: MappingRow,
  source: StockIdentity,
  trustedDestination: StockIdentity | null,
  sourceCreations: ReadonlyMap<number, PropertiesStockSeed>
) {
  const { line, label, productName } = row;
  requireUsable(source, label);
  if (
    source.id < 0 &&
    (!trustedDestination || sourceCreations.get(source.id)?.destinationItemId !== trustedDestination.id)
  ) {
    throw new StockMappingError(label + ": " + messages.destinationMismatch + " (barcode " + line.barcode.trim() + ")");
  }
  if (normName(line.itemName) && productName(line.itemName) !== productName(source.name)) {
    throw new StockMappingError(label + ": " + messages.sourceMismatch);
  }
}

function resolveTrustedSource(
  input: StockMappingInput,
  index: StockIndex,
  row: MappingRow,
  trustedDestination: StockIdentity,
  sourceCreations: Map<number, PropertiesStockSeed>
) {
  const { items, sourceCompanyId } = input;
  const { byItemCode, byItemName, add, byCode, byName } = index;
  const { line, label, productName } = row;
  requireUsable(trustedDestination, label);
  let source = byItemCode(sourceCompanyId, trustedDestination.code, label);
  if (!source) {
    if (
      items.some(
        (item) => item.companyId === sourceCompanyId && productName(item.name) === productName(trustedDestination.name)
      ) ||
      byItemName(sourceCompanyId, trustedDestination.name, label)
    ) {
      throw new StockMappingError(label + ": " + messages.sourceMismatch);
    }
    source = {
      ...trustedDestination,
      id: -1 - sourceCreations.size,
      companyId: sourceCompanyId,
      stockGroupId: null,
    };
    sourceCreations.set(source.id, {
      itemId: source.id,
      destinationItemId: trustedDestination.id,
      code: source.code,
      name: source.name,
      uom: source.uom,
      aliases: [],
    });
    add(byCode, sourceCompanyId + ":" + normCode(source.code), source);
    add(byName, sourceCompanyId + ":" + normName(source.name), source);
  }
  if (source.id < 0 && normCode(line.barcode) !== normCode(source.code)) {
    const seed = defined(sourceCreations.get(source.id), "planned source stock item");
    if (seed.destinationItemId !== trustedDestination.id)
      throw new StockMappingError(
        label + ": " + messages.destinationMismatch + " (barcode " + line.barcode.trim() + ")"
      );
    const alias = line.barcode.trim();
    seed.aliases.push(alias);
    add(byCode, sourceCompanyId + ":" + normCode(alias), source);
  }
  return source;
}

function resolveDestination(
  index: StockIndex,
  row: MappingRow,
  source: StockIdentity,
  sourceByCode: StockIdentity | null
) {
  const { line, label, productName } = row;
  const { byItemCode, byItemName } = index;
  // Code/alias identity wins over a non-unique descriptive name. Distinct
  // articles can legitimately share their display name (e.g. SP.059 and
  // TS.020). Keep strict rejection for ambiguous codes/aliases and for
  // conflicting identities returned by the two explicit code lookups.
  const destinationBySourceCode = byItemCode(line.destinationCompanyId, source.code, label);
  const destinationByBarcode = byItemCode(line.destinationCompanyId, line.barcode, label);
  const codeCandidates = [destinationBySourceCode, destinationByBarcode].filter(
    (item): item is StockIdentity => item !== null
  );
  const destinationByName = codeCandidates.length ? null : byItemName(line.destinationCompanyId, source.name, label);
  const describe = (item: StockIdentity) => item.code + ' "' + item.name + '"';
  const conflict = (detail: string) =>
    new StockMappingError(
      label + ": " + messages.destinationMismatch + " (Properties " + describe(source) + "; " + detail + ")"
    );
  let candidates = [
    ...new Map([...codeCandidates, ...(destinationByName ? [destinationByName] : [])].map((c) => [c.id, c])).values(),
  ];
  if (candidates.length > 1) {
    // The Properties code and the workbook barcode point at different ERP
    // articles. Keep the one that is actually the same product (name and
    // unit); refuse only if that does not single one out.
    const same = candidates.filter(
      (c) => productName(c.name) === productName(source.name) && normUnit(c.uom) === normUnit(source.uom)
    );
    if (same.length !== 1) throw conflict("ERP " + candidates.map(describe).join(" vs "));
    candidates = same;
  }
  const destination = candidates[0] ?? null;
  function verifyDestination(destination: StockIdentity) {
    requireUsable(destination, label);
    // An exact code/alias match on the verified Properties code (or on the
    // barcode that identified the Properties item) is authoritative: stock
    // descriptions legitimately drift between companies (prefixes, "Kgs" vs
    // "KG", renamed articles). The unit check below still applies. A
    // destination found only through some other identifier must agree on name.
    const codeAuthoritative =
      destination.id === destinationBySourceCode?.id ||
      (destination.id === destinationByBarcode?.id && sourceByCode !== null);
    if (
      codeAuthoritative
        ? sizeTokens(destination.name) !== sizeTokens(source.name)
        : productName(destination.name) !== productName(source.name)
    ) {
      throw conflict("ERP " + describe(destination));
    }
    if (normUnit(destination.uom) !== normUnit(source.uom)) {
      throw new StockMappingError(label + ": " + messages.unitMismatch);
    }
  }
  if (destination) verifyDestination(destination);
  return { destination, conflict };
}

/** Reconcile a preflight plan with IDs returned by transactional inserts. */
export function finalizedStockItemId(assignment: VerifiedStockAssignment, newIds: ReadonlyMap<string, number>): number {
  const id = assignment.destinationItemId ?? (assignment.creationKey ? newIds.get(assignment.creationKey) : null);
  if (!Number.isSafeInteger(id) || !id || id <= 0) {
    throw new StockMappingError(messages.missingMapping);
  }
  return id;
}
