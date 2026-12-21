import type { CustomUserType } from "@shared/customUserTypes";
import type { AccessControlResource } from "@shared/accessControlV2";
import type { CustomBusinessGrant } from "@shared/customBusinessActions";

const partyPages: Partial<Record<AccessControlResource, string>> = {
  "erp.suppliers": "page_suppliers",
  "erp.customers": "page_customers",
};

const partyMetadata: Partial<Record<AccessControlResource, ReadonlySet<string>>> = {
  "erp.suppliers": new Set(["legalName", "code", "email", "phone", "address", "taxId", "paymentTerms", "companyId"]),
  "erp.customers": new Set(["legalName", "phone", "statementNote", "paymentTermsDays", "companyId", "id", "code"]),
};

/** Metadata edits cannot be used to deactivate, delete or alter financial fields. */
export function customPartyActionAllowed(
  entry: CustomUserType,
  action: Pick<CustomBusinessGrant, "resource" | "action">,
  body: unknown
): boolean {
  if (action.action === "create") return true; // Existing reviewed create guard checks its page.
  const key = partyPages[action.resource];
  if (!key) return true; // Existing Factory page policy applies.
  if (!entry.grants.includes(key)) return false;
  const fields = partyMetadata[action.resource];
  if (action.action !== "edit" || !fields) return true;
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  return Object.keys(body).every((field) => fields.has(field));
}
