/**
 * Read-only current tenant and warehouse labels for posted Properties rentals.
 * Never rewrite historical GL vouchers or voucher-entry narrations.
 */
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "../../db";
import { propertyContracts, propertyPayments, propertyUnits } from "@shared/schema";
import {
  appendRentalTenantName,
  replaceRentalWarehouseLabel,
  rentalGuaranteeContractId,
  rentalHistoricalContractId,
} from "./rentalVoucherTenantDescription";

type VoucherRow = {
  id: number;
  voucherNumber: string;
  voucherType: string;
  description: string | null;
  narration?: string | null;
};

type ContractLabel = {
  contractId: number;
  tenantName: string;
  unitNumber: string | null;
  locationGroup: string | null;
};

const contractLabelFields = {
  contractId: propertyContracts.id,
  tenantName: propertyContracts.tenantName,
  unitNumber: propertyUnits.unitNumber,
  locationGroup: propertyUnits.locationGroup,
};

const unitJoin = and(
  eq(propertyContracts.unitId, propertyUnits.id),
  eq(propertyContracts.companyId, propertyUnits.companyId),
  eq(propertyContracts.module, propertyUnits.module),
);

export async function withPropertiesRentalTenantNames<T extends VoucherRow>(
  companyId: number,
  rows: T[]
): Promise<T[]> {
  const cashVouchers = rows.filter((row) => row.voucherType === "Payment" || row.voucherType === "Receipt");
  const rentVoucherIds = cashVouchers.filter((row) => row.voucherNumber.startsWith("RENT-")).map((row) => row.id);
  const contractByVoucher = new Map<number, number>();
  for (const voucher of rows) {
    const isCash = voucher.voucherType === "Payment" || voucher.voucherType === "Receipt";
    if (!isCash && voucher.voucherType !== "Journal") continue;
    const contractId = rentalGuaranteeContractId(voucher.voucherNumber)
      ?? (voucher.voucherType === "Journal" ? rentalHistoricalContractId(companyId, voucher.id, voucher.voucherNumber) : undefined);
    if (contractId !== undefined) contractByVoucher.set(voucher.id, contractId);
  }
  if (rentVoucherIds.length === 0 && contractByVoucher.size === 0) return rows;

  const labelsByVoucher = new Map<number, ContractLabel>();
  const ambiguous = new Set<number>();
  if (rentVoucherIds.length) {
    const matches = await db
      .select({ voucherId: propertyPayments.voucherId, ...contractLabelFields })
      .from(propertyPayments)
      .innerJoin(propertyContracts, eq(propertyPayments.contractId, propertyContracts.id))
      .leftJoin(propertyUnits, unitJoin)
      .where(and(
        eq(propertyPayments.companyId, companyId),
        eq(propertyPayments.module, "PROPERTIES"),
        or(eq(propertyContracts.companyId, companyId), eq(propertyContracts.linkedCompanyId, companyId)),
        inArray(propertyPayments.voucherId, rentVoucherIds),
      ));
    for (const match of matches) {
      if (match.voucherId == null) continue;
      const previous = labelsByVoucher.get(match.voucherId);
      if (previous && previous.contractId !== match.contractId) ambiguous.add(match.voucherId);
      labelsByVoucher.set(match.voucherId, match);
    }
  }
  if (contractByVoucher.size) {
    const contracts = await db
      .select(contractLabelFields)
      .from(propertyContracts)
      .leftJoin(propertyUnits, unitJoin)
      .where(and(
        eq(propertyContracts.companyId, companyId),
        eq(propertyContracts.module, "PROPERTIES"),
        inArray(propertyContracts.id, [...new Set(contractByVoucher.values())]),
      ));
    const labelsByContract = new Map(contracts.map((contract) => [contract.contractId, contract]));
    for (const [voucherId, contractId] of contractByVoucher) {
      const label = labelsByContract.get(contractId);
      if (label) labelsByVoucher.set(voucherId, label);
    }
  }

  return rows.map((voucher) => {
    const label = labelsByVoucher.get(voucher.id);
    if (!label || ambiguous.has(voucher.id)) return voucher;
    const current = replaceRentalWarehouseLabel(voucher.description, label.locationGroup, label.unitNumber);
    const description = appendRentalTenantName(current, label.tenantName);
    const narration = voucher.narration;
    return {
      ...voucher,
      description,
      ...(typeof narration === "string" ? {
        narration: narration.split(" | ").map((part) =>
          replaceRentalWarehouseLabel(part, label.locationGroup, label.unitNumber)
        ).join(" | "),
      } : {}),
    };
  });
}

/** Adapt statement rows without touching balance, ordering, or original booked data. */
export async function withPropertiesRentalStatementNames<T extends {
  voucherId?: unknown;
  companyId?: unknown;
  voucherNumber?: unknown;
  voucherType?: unknown;
  voucherDescription?: unknown;
  narration?: unknown;
}>(companyId: number | undefined, rows: T[]): Promise<T[]> {
  if (companyId == null) return rows;
  const eligible = rows.flatMap((row, index) => {
    if (row.companyId !== companyId || typeof row.voucherId !== "number"
      || typeof row.voucherNumber !== "string" || typeof row.voucherType !== "string") return [];
    return [{
      index, id: row.voucherId, voucherNumber: row.voucherNumber, voucherType: row.voucherType,
      description: typeof row.voucherDescription === "string" ? row.voucherDescription : null,
      narration: typeof row.narration === "string" ? row.narration : null,
    }];
  });
  const presented = await withPropertiesRentalTenantNames(companyId, eligible);
  const updated = new Map(presented.filter((row, i) => row !== eligible[i]).map((row) => [row.index, row]));
  return rows.map((row, index) => {
    const match = updated.get(index);
    return match ? { ...row, voucherDescription: match.description, narration: match.narration } : row;
  });
}

/** Voucher detail entries may carry the same historical label independently. */
export async function withPropertiesRentalEntryNames<T extends { narration?: unknown }>(
  companyId: number | undefined, voucher: VoucherRow, entries: T[],
): Promise<T[]> {
  if (companyId == null) return entries;
  const candidates = entries.map((entry, index) => ({
    ...voucher, index, narration: typeof entry.narration === "string" ? entry.narration : null,
  }));
  const displayed = await withPropertiesRentalTenantNames(companyId, candidates);
  return entries.map((entry, index) =>
    typeof entry.narration === "string" && displayed[index].narration !== entry.narration
      ? { ...entry, narration: displayed[index].narration }
      : entry,
  );
}
