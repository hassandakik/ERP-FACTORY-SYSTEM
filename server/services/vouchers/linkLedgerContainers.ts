// Extracted from ../../routes/vouchers/registerVoucherListRoutes.ts
import { db } from "../../db";
import { containers } from "@shared/schema";
import { and, inArray } from "drizzle-orm";
import { buildUnifiedSupplierLedger } from "../../routes/vouchers/unifiedSupplierLedger";

export async function linkLedgerContainers(
  result: Awaited<ReturnType<typeof buildUnifiedSupplierLedger>>,
  companyIds: number[]
) {
  // Extract container numbers from narrations and resolve their IDs so the
  // frontend can build direct links.  Shipping container numbers follow the
  // ISO 6346 format: 4 uppercase letters + 7 digits (e.g. HASU5142160).
  const containerNumRegex = /[A-Z]{4}\d{7}/g;
  const containerNumberSet = new Set<string>();
  for (const t of result) {
    if (t.type !== "opening" && t.description) {
      const matches = t.description.match(containerNumRegex);
      if (matches) matches.forEach((m: string) => containerNumberSet.add(m));
    }
  }

  const containerIdMap = new Map<string, number>();
  if (containerNumberSet.size > 0) {
    const containerRows = await loadContainerRows(companyIds, containerNumberSet);
    for (const c of containerRows) {
      containerIdMap.set(c.containerNumber, c.id);
    }
  }

  attachContainerLinks(result, containerNumRegex, containerIdMap);
}
async function loadContainerRows(companyIds: number[], containerNumberSet: Set<string>) {
  return await db
    .select({ id: containers.id, containerNumber: containers.containerNumber })
    .from(containers)
    .where(
      and(
        inArray(containers.companyId, companyIds),
        inArray(containers.containerNumber, Array.from(containerNumberSet))
      )
    );
}

function attachContainerLinks(
  result: Awaited<ReturnType<typeof buildUnifiedSupplierLedger>>,
  containerNumRegex: RegExp,
  containerIdMap: Map<string, number>
) {
  for (const t of result) {
    if (t.type !== "opening" && t.description) {
      const matches = t.description.match(containerNumRegex);
      if (matches && matches.length > 0) {
        t.containerNumber = matches[0];
        t.containerId = containerIdMap.get(matches[0]) ?? null;
      }
    }
  }
}
