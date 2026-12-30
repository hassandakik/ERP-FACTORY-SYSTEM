import { COMPANY } from "./knownCompanies";

/** Report-only pilot. Neither this cutoff nor this report changes the ledger. */
export const GC_LSHI_MOVEMENT_START = "2026-12-09";
export const GC_LSHI_MOVEMENT_COMPANY_ID = COMPANY.HADI;

export interface GcLshiMovement {
  companyId: number;
  startDate: string;
  asOf: string;
  netPayableUsd: number | null;
  count: number;
  vouchers: {
    id: number;
    number: string;
    date: string;
    description: string | null;
    movementUsd: number | null;
  }[];
}
