import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";

export type DbLike = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export const RETIRED_GOLDEN_COAST_MUTATIONS: ReadonlyArray<{
  method: "POST" | "PATCH";
  pattern: RegExp;
}> = [
  { method: "POST", pattern: /^\/opening-stock\/?$/ },
  { method: "POST", pattern: /^\/sales\/?$/ },
  { method: "POST", pattern: /^\/sales\/[^/]+\/reverse\/?$/ },
  { method: "POST", pattern: /^\/offload\/?$/ },
  { method: "POST", pattern: /^\/offload\/[^/]+\/reverse\/?$/ },
  { method: "POST", pattern: /^\/prepaid\/?$/ },
  { method: "POST", pattern: /^\/containers\/?$/ },
  { method: "PATCH", pattern: /^\/containers\/[^/]+\/?$/ },
  { method: "POST", pattern: /^\/containers\/[^/]+\/cancel\/?$/ },
];

export { isGoldenCoastCompany } from "../goldenCoastCompany";
