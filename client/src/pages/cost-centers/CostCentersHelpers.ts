// Extracted from ./CostCenters.tsx
import { z } from "zod";
import type { CostCenter } from "@/api/costCentersApi";
import { costCentersText } from "@/i18n/catalog/cost-centers";

export const detailsSchema = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string(),
  parentId: z.string(),
});
export type Form = z.infer<typeof detailsSchema>;

export const emptyForm: Form = { code: "", name: "", description: "", parentId: "root" };

export function detailsFrom(center: CostCenter): Form {
  return {
    code: center.code,
    name: center.name,
    description: center.description || "",
    parentId: center.parentId == null ? "root" : String(center.parentId),
  };
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : costCentersText("cost-centers.requestFailed");
}

export function sortCenters(centers: CostCenter[]) {
  const map = new Map<number, CostCenter[]>();
  centers.forEach((center) => {
    const key = center.parentId != null && centers.some((c) => c.id === center.parentId) ? center.parentId : 0;
    map.set(key, [...(map.get(key) || []), center]);
  });
  const result: Array<{ center: CostCenter; depth: number }> = [];
  const seen = new Set<number>();
  function visit(parent: number, depth: number) {
    for (const center of (map.get(parent) || []).sort((a, b) => a.code.localeCompare(b.code))) {
      if (seen.has(center.id)) continue;
      seen.add(center.id);
      result.push({ center, depth });
      visit(center.id, depth + 1);
    }
  }
  visit(0, 0);
  centers.filter((c) => !seen.has(c.id)).forEach((c) => result.push({ center: c, depth: 0 }));
  return result;
}
