import { defined } from "@shared/defined";
/** Parent cutover is a topology operation, not a journal or balance transfer. */
export type ParentCompany = {
  id: number;
  name: string;
  companyType: string;
  active: boolean;
  baseCurrency: string | null;
  parentCompanyId: number | null;
};

export type ParentChildDecision = {
  companyId: number;
  action: "reparent" | "keep";
  evidence: string;
};

function documented(value: string) {
  return typeof value === "string" && value.trim().length >= 8 && value.length <= 2000;
}

export function assertAcyclicCompanyTopology(companies: readonly ParentCompany[]) {
  const map = new Map<number, ParentCompany>();
  for (const company of companies) {
    if (!Number.isSafeInteger(company.id) || company.id <= 0 || map.has(company.id)) {
      throw new Error("Invalid or repeated company in parent topology");
    }
    map.set(company.id, company);
  }
  for (const company of companies) {
    const seen = new Set<number>();
    let current: ParentCompany | undefined = company;
    while (current) {
      if (seen.has(current.id)) throw new Error("Company parent cycle: " + company.id);
      seen.add(current.id);
      if (current.parentCompanyId === null) break;
      const parent = map.get(current.parentCompanyId);
      if (!parent) throw new Error("Missing parent in complete topology: " + current.id);
      current = parent;
    }
  }
}

type TopologyInput = Parameters<typeof planPropertiesParentTopology>[0];
type TopologyChange = { companyId: number; oldParentId: number | null; newParentId: number | null };

function activeUsdCompany(company: ParentCompany, companyType: string) {
  return company.companyType === companyType && company.active && company.baseCurrency === "USD";
}

function verifiedParentPair(input: TopologyInput) {
  const { companies, formerParentId, propertiesId } = input;
  const formerParent = companies.find((c) => c.id === formerParentId);
  const properties = companies.find((c) => c.id === propertiesId);
  if (
    !formerParent ||
    !properties ||
    formerParentId === propertiesId ||
    !activeUsdCompany(formerParent, "erp") ||
    !activeUsdCompany(properties, "properties")
  ) {
    throw new Error("Active USD ERP and Properties parent pair required");
  }
  if (formerParent.parentCompanyId !== null || input.globalParentValue !== String(formerParentId)) {
    throw new Error("Explicit and global original parent must agree before cutover");
  }
  if (properties.parentCompanyId !== null && properties.parentCompanyId !== formerParentId) {
    throw new Error("Properties belongs to a different hierarchy; separate review required");
  }
  return properties;
}

function validatedChildDecisions(children: ParentCompany[], childDecisions: readonly ParentChildDecision[]) {
  const decisions = new Map<number, ParentChildDecision>();
  for (const d of childDecisions) {
    if (
      !children.some((c) => c.id === d.companyId) ||
      decisions.has(d.companyId) ||
      !["keep", "reparent"].includes(d.action) ||
      !documented(d.evidence)
    ) {
      throw new Error("Unknown, repeated or undocumented former-child decision");
    }
    decisions.set(d.companyId, { ...d, evidence: d.evidence.trim() });
  }
  return decisions;
}

function topologyAfterChanges(companies: readonly ParentCompany[], changes: TopologyChange[]) {
  const next = companies.map((c) => ({
    ...c,
    parentCompanyId: changes.find((x) => x.companyId === c.id)?.newParentId ?? c.parentCompanyId,
  }));
  // Null is a deliberate detach, not a missing value.
  for (const change of changes) {
    defined(
      next.find((c) => c.id === change.companyId),
      `company ${change.companyId}`
    ).parentCompanyId = change.newParentId;
  }
  return next;
}

export function planPropertiesParentTopology(input: {
  companies: readonly ParentCompany[];
  formerParentId: number;
  propertiesId: number;
  globalParentValue: string | null;
  authorizedCompanyIds: readonly number[];
  childDecisions: readonly ParentChildDecision[];
}) {
  const { companies, formerParentId, propertiesId } = input;
  assertAcyclicCompanyTopology(companies);
  const allowed = new Set(input.authorizedCompanyIds);
  if (companies.some((c) => !allowed.has(c.id))) throw new Error("Complete authorized company topology required");
  const properties = verifiedParentPair(input);
  const children = companies
    .filter((c) => c.parentCompanyId === formerParentId && c.id !== propertiesId)
    .sort((a, b) => a.id - b.id);
  const decisions = validatedChildDecisions(children, input.childDecisions);
  const heldReasons: string[] = [];
  const changes = [
    { companyId: formerParentId, oldParentId: null as number | null, newParentId: propertiesId as number | null },
  ];
  const enrolledCompanyIds = [formerParentId];
  if (properties.parentCompanyId === formerParentId) {
    changes.unshift({ companyId: propertiesId, oldParentId: formerParentId, newParentId: null });
  }
  const reviewedChildren = children.map((c) => {
    const decision = decisions.get(c.id);
    if (!decision) heldReasons.push("missing-child-decision:" + c.id);
    if (decision?.action === "reparent") {
      if (!c.active || c.companyType !== "erp" || c.baseCurrency !== "USD") {
        heldReasons.push("non-eligible-child:" + c.id);
      } else {
        changes.push({ companyId: c.id, oldParentId: formerParentId, newParentId: propertiesId });
        enrolledCompanyIds.push(c.id);
      }
    }
    return {
      companyId: c.id,
      name: c.name,
      companyType: c.companyType,
      active: c.active,
      currentParentId: c.parentCompanyId,
      decision: decision ?? null,
    };
  });
  const next = topologyAfterChanges(companies, changes);
  assertAcyclicCompanyTopology(next);
  return {
    formerParentId,
    propertiesId,
    globalParentBefore: input.globalParentValue,
    globalParentAfter: String(propertiesId),
    changes,
    reviewedChildren,
    enrolledCompanyIds: enrolledCompanyIds.sort((a, b) => a - b),
    unchangedCompanyIds: companies
      .filter((c) => !changes.some((x) => x.companyId === c.id))
      .map((c) => c.id)
      .sort((a, b) => a - b),
    heldReasons: heldReasons.sort(),
    topologyAfter: next.sort((a, b) => a.id - b.id),
    existingOpeningBalancesEdited: false as const,
    postingAuthorized: false as const,
  };
}
