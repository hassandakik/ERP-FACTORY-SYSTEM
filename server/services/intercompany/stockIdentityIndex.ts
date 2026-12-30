import { COMPANY } from "@shared/knownCompanies";
import { type StockAliasIdentity, type IncomingStockLine } from "./stockRowIdentity";
import { stockMatchingMessages as messages } from "./stockMatchingMessages";
import type { KinshasaHistoricalStockProof } from "./payment-core/kinshasaHistoricalStockProof";
import {
  type StockIdentity,
  StockMappingError,
  normCode,
  normName,
  normUnit,
  requireUsable,
} from "./VerifiedStockAssignment";

export type StockMappingInput = {
  sourceCompanyId: number;
  lines: readonly IncomingStockLine[];
  items: readonly StockIdentity[];
  aliases: readonly StockAliasIdentity[];
  allowedDestinationIds: readonly number[];
  kinshasaEurogulfStockGroupId?: number;
  historicalStockProofs?: ReadonlyMap<number, KinshasaHistoricalStockProof | null>;
};

export function indexStock({ items, aliases }: StockMappingInput) {
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const byCode = new Map<string, Map<number, StockIdentity>>();
  const byName = new Map<string, Map<number, StockIdentity>>();
  const add = (map: Map<string, Map<number, StockIdentity>>, key: string, item: StockIdentity) => {
    if (!key) return;
    const values = map.get(key) ?? new Map<number, StockIdentity>();
    values.set(item.id, item);
    map.set(key, values);
  };
  for (const item of items) {
    add(byCode, item.companyId + ":" + normCode(item.code), item);
    add(byName, item.companyId + ":" + normName(item.name), item);
  }
  for (const alias of aliases) {
    const target = itemsById.get(alias.stockItemId);
    // Ignore unrelated aliases; any alias claiming an item in another company
    // is invalid and must not silently grant an intercompany match.
    if (!target || target.companyId !== alias.companyId) {
      throw new StockMappingError(messages.destinationMismatch + ": " + alias.aliasCode);
    }
    add(byCode, alias.companyId + ":" + normCode(alias.aliasCode), target);
  }

  const single = (map: Map<string, Map<number, StockIdentity>>, key: string, label: string, ambiguity: string) => {
    const entries = [...(map.get(key)?.values() ?? [])];
    if (entries.length > 1) throw new StockMappingError(label + ": " + ambiguity);
    return entries[0] ?? null;
  };
  const byItemCode = (companyId: number, code: string, label: string) =>
    code.trim() ? single(byCode, companyId + ":" + normCode(code), label, messages.codeAmbiguous) : null;
  const byItemName = (companyId: number, name: string, label: string) =>
    normName(name) ? single(byName, companyId + ":" + normName(name), label, messages.nameAmbiguous) : null;
  return { itemsById, byItemCode, byItemName, add, byCode, byName };
}

export type StockIndex = ReturnType<typeof indexStock>;

export function trustedStock(input: StockMappingInput, index: StockIndex, line: IncomingStockLine, label: string) {
  const { sourceCompanyId } = input;
  const { byItemCode } = index;
  const scopeMatches =
    sourceCompanyId === COMPANY.HASSAN_PROPERTIES &&
    line.destinationCompanyId === COMPANY.KINSHASA &&
    !!input.kinshasaEurogulfStockGroupId &&
    /^eg\d+$/i.test(line.barcode.trim());
  const eligibleDestination = scopeMatches ? byItemCode(line.destinationCompanyId, line.barcode, label) : null;
  const trustedDestination =
    eligibleDestination?.stockGroupId === input.kinshasaEurogulfStockGroupId &&
    eligibleDestination &&
    /^eg\d+$/i.test(eligibleDestination.code.trim())
      ? eligibleDestination
      : null;
  return trustedDestination;
}

function matchesProofIdentity(
  proof: KinshasaHistoricalStockProof,
  candidate: StockIdentity,
  trustedDestination: StockIdentity,
  sourceCompanyId: number
) {
  return !(
    proof.propertiesCompanyId !== sourceCompanyId ||
    candidate.companyId !== sourceCompanyId ||
    proof.erpCompanyId !== trustedDestination.companyId ||
    proof.erpStockItemId !== trustedDestination.id ||
    proof.storageCode !== "IC-HIST-" + trustedDestination.companyId + "-" + trustedDestination.id ||
    // The placeholder storage code, or the destination code it was renamed to.
    (candidate.code !== proof.storageCode && normCode(candidate.code) !== normCode(proof.original.code))
  );
}

function matchesOriginalStock(
  proof: KinshasaHistoricalStockProof,
  candidate: StockIdentity,
  trustedDestination: StockIdentity,
  line: IncomingStockLine
) {
  return !(
    normCode(proof.original.code) !== normCode(trustedDestination.code) ||
    ![proof.original.code, ...proof.original.aliases].some((code) => normCode(code) === normCode(line.barcode)) ||
    proof.original.groupId !== trustedDestination.stockGroupId ||
    normUnit(proof.original.uom) !== normUnit(trustedDestination.uom) ||
    normUnit(proof.original.uom) !== normUnit(candidate.uom)
  );
}

export function historicalSource(
  input: StockMappingInput,
  index: StockIndex,
  line: IncomingStockLine,
  label: string,
  trustedDestination: StockIdentity | null
) {
  const { sourceCompanyId } = input;
  const { itemsById } = index;
  const proof = trustedDestination ? input.historicalStockProofs?.get(trustedDestination.id) : undefined;
  let scopedSource: StockIdentity | null = null;
  if (proof !== undefined && trustedDestination) {
    const candidate = proof
      ? itemsById.get(proof.resolvedPropertiesStockItemId ?? proof.propertiesStockItemId)
      : undefined;
    if (
      !proof ||
      !candidate ||
      !matchesProofIdentity(proof, candidate, trustedDestination, sourceCompanyId) ||
      !matchesOriginalStock(proof, candidate, trustedDestination, line)
    )
      throw new StockMappingError(
        label + ": " + messages.destinationMismatch + " (historical proof for " + line.barcode.trim() + ")"
      );
    scopedSource = requireUsable(candidate, label);
  }
  return scopedSource;
}
