import type { MhdPerformance } from "@shared/mhdInventory";
import { pool } from "../../db";
import { mhdIdentitySql } from "./mhdIdentityQuery";
import type { MhdIdentity } from "./mhdItemMatching";

export function readMhdIdentityRows(
  companies: number[],
  locations: number[],
  from: string | null,
  to: string | null,
  otwCompanies: number[]
) {
  return pool.query<MhdIdentity & { metrics: MhdPerformance }>(mhdIdentitySql, [
    companies,
    locations,
    from,
    to,
    otwCompanies,
  ]);
}
