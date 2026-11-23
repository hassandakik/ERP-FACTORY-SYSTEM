// Extracted from ./goldenCoastPhase1Posting.ts
import { type PostingAccount } from "../../partnerAccountingPhase1";

export type GoldenCoastPhase1EventType =
  | "partner_cash_contribution"
  | "inventory_in_transit_contribution"
  | "container_reserve_plan"
  | "funding_allocation_plan"
  | "container_cost_payment"
  | "container_offload"
  | "savings_transfer"
  | "owner_withdrawal"
  | "sale_economics"
  | "location_sale";

export interface GoldenCoastLedgerRoleRequirement {
  accountId: number;
  label: string;
  allowedSubTypes: string[];
}

export class GoldenCoastPhase1InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoldenCoastPhase1InputError";
  }
}

export function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new GoldenCoastPhase1InputError(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

export function requiredText(value: unknown, label: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new GoldenCoastPhase1InputError(`${label} is required`);
  return text;
}

export function positiveId(value: unknown, label: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new GoldenCoastPhase1InputError(`${label} must be a positive integer`);
  }
  return id;
}

export function postingAccount(value: unknown, label: string): PostingAccount {
  const input = record(value, label);
  if (input.kind !== "ledger" && input.kind !== "bank") {
    throw new GoldenCoastPhase1InputError(`${label}.kind must be "ledger" or "bank"`);
  }
  return {
    kind: input.kind,
    id: positiveId(input.id, `${label}.id`),
    ...(typeof input.name === "string" && input.name.trim() ? { name: input.name.trim() } : {}),
  };
}

export function ledgerAccount(value: unknown, label: string): PostingAccount {
  const account = postingAccount(value, label);
  if (account.kind !== "ledger") {
    throw new GoldenCoastPhase1InputError(`${label} must reference a ledger account`);
  }
  return account;
}

export function eventType(input: Record<string, unknown>): GoldenCoastPhase1EventType {
  const value = requiredText(input.type, "event.type") as GoldenCoastPhase1EventType;
  const supported: GoldenCoastPhase1EventType[] = [
    "partner_cash_contribution",
    "inventory_in_transit_contribution",
    "container_reserve_plan",
    "funding_allocation_plan",
    "container_cost_payment",
    "container_offload",
    "savings_transfer",
    "owner_withdrawal",
    "sale_economics",
    "location_sale",
  ];
  if (!supported.includes(value)) {
    throw new GoldenCoastPhase1InputError(`Unsupported Phase 1 event type: ${value}`);
  }
  return value;
}

function roleRequirement(value: unknown, label: string, allowedSubTypes: string[]): GoldenCoastLedgerRoleRequirement {
  const account = ledgerAccount(value, label);
  return { accountId: account.id, label, allowedSubTypes };
}

export function getGoldenCoastPhase1LedgerRoleRequirements(event: unknown): GoldenCoastLedgerRoleRequirement[] {
  const input = record(event, "event");
  const type = eventType(input);
  const capitalSubTypes = ["gc_partner_capital", "gc_owner_capital"];

  switch (type) {
    case "partner_cash_contribution":
      return [roleRequirement(input.partnerCapitalAccount, "event.partnerCapitalAccount", capitalSubTypes)];
    case "inventory_in_transit_contribution":
      return [
        roleRequirement(input.stockOtwAccount, "event.stockOtwAccount", ["sp_goods_otw"]),
        roleRequirement(input.partnerCapitalAccount, "event.partnerCapitalAccount", capitalSubTypes),
      ];
    case "container_cost_payment":
      return [roleRequirement(input.stockOtwAccount, "event.stockOtwAccount", ["sp_goods_otw"])];
    case "container_offload":
      return [
        roleRequirement(input.inventoryAccount, "event.inventoryAccount", ["sp_stock"]),
        roleRequirement(input.stockOtwAccount, "event.stockOtwAccount", ["sp_goods_otw"]),
      ];
    case "owner_withdrawal":
      return [roleRequirement(input.ownerDrawingsAccount, "event.ownerDrawingsAccount", ["gc_owner_drawings"])];
    case "location_sale":
      return [
        roleRequirement(input.salesRevenueAccount, "event.salesRevenueAccount", ["sp_sales"]),
        roleRequirement(input.cogsAccount, "event.cogsAccount", ["sp_cogs"]),
        roleRequirement(input.inventoryAccount, "event.inventoryAccount", ["sp_stock"]),
      ];
    default:
      return [];
  }
}
