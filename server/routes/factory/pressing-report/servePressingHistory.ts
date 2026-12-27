import type { Request, Response } from "express";
import { pressingReportFiltersSchema } from "@shared/pressingReportContracts";
import {
  pressingHistoryContract,
  pressingHistoryKinds,
  pressingHistoryValues,
  type PressingHistoryField,
} from "@shared/pressingHistoryColumnFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { serveCompleteHistory } from "../../../lib/completeHistorySnapshot";
import { withHistoryReadSnapshot } from "../../../lib/withHistoryReadSnapshot";
import { toMoney } from "../../../lib/money";
import { context } from "./factoryPressingReportRoutesConditions";
import { invalidDateTimeRange } from "../../../services/factory/pressing-report/factoryPressingReportConditions";
import { report } from "../../../services/factory/pressing-report/factoryPressingReportReport";

type PressingSnapshotRow = Partial<Record<PressingHistoryField, unknown>> & {
  operatorUserId: string;
  operatorName: string | null;
  weightKg: string | number;
  voided?: boolean;
  voidedAt?: unknown;
  bales?: number;
};

export async function servePressingHistory(req: Request, res: Response) {
  const ctx = await context(req);
  const access = await getActiveCompanyPermissionContext(req);
  res.setHeader("Cache-Control", "private, no-store");
  if (req.query.historyCompanyId !== String(ctx.companyId))
    return res.status(409).json({ message: "Selected company changed; reload history." });
  const {
    history,
    historyCompanyId,
    historyLimit,
    historyOffset,
    historyToken,
    headerFilters,
    headerField,
    headerSearch,
    headerOffset,
    ...raw
  } = req.query;
  const filters = pressingReportFiltersSchema.parse(raw);
  if (invalidDateTimeRange(filters)) return res.status(400).json({ message: "Invalid pressing date/time range." });
  const contract = pressingHistoryContract(filters.mode);
  const headers = contract.parse(headerFilters);
  if (!headers) return res.status(400).json({ message: "Invalid pressing column filters." });
  if (headerField !== undefined) {
    if (
      !contract.isField(headerField) ||
      typeof headerSearch !== "string" ||
      headerSearch.length > 100 ||
      typeof headerOffset !== "string" ||
      !/^\d{1,6}$/.test(headerOffset)
    )
      return res.status(400).json({ message: "Invalid pressing column options request." });
    const data = await withHistoryReadSnapshot(() => report(ctx, filters, true));
    return res.json(
      searchLoadedColumnFacet(
        loadedColumnFacet(data.rows, headers, pressingHistoryValues, headerField, pressingHistoryKinds),
        headerSearch,
        Number(headerOffset)
      )
    );
  }
  const identity = { filters, headers, supervisor: ctx.supervisor, canCorrect: ctx.canCorrect };
  return await serveCompleteHistory(req, res, access, identity, () =>
    withHistoryReadSnapshot(async () => {
      const data = await report(ctx, filters, true);
      const rows = applyLoadedColumnHeaders<PressingSnapshotRow, PressingHistoryField>(
        data.rows as PressingSnapshotRow[],
        headers,
        pressingHistoryValues,
        pressingHistoryKinds
      );
      let totalBales = 0,
        voidedBales = 0,
        totalKg = toMoney(0);
      const workers = new Map<
        string,
        { userId: string; name: string | null; totalBales: number; totalKg: ReturnType<typeof toMoney> }
      >();
      for (const row of rows) {
        const count = filters.mode === "detailed" ? 1 : Number(row.bales);
        if (
          !Number.isSafeInteger(count) ||
          count <= 0 ||
          typeof row.operatorUserId !== "string" ||
          !Number.isFinite(Number(row.weightKg))
        )
          throw new Error("Invalid pressing history row");
        if (row.voided || row.voidedAt) {
          voidedBales += count;
          continue;
        }
        totalBales += count;
        totalKg = totalKg.plus(toMoney(row.weightKg));
        const worker = workers.get(row.operatorUserId) ?? {
          userId: row.operatorUserId,
          name: row.operatorName,
          totalBales: 0,
          totalKg: toMoney(0),
        };
        worker.totalBales += count;
        worker.totalKg = worker.totalKg.plus(toMoney(row.weightKg));
        workers.set(worker.userId, worker);
      }
      return {
        items: rows,
        metadata: {
          total: rows.length,
          summary: {
            totalBales,
            totalKg: totalKg.toFixed(3),
            voidedBales,
            byOperator: [...workers.values()].map((worker) => ({ ...worker, totalKg: worker.totalKg.toFixed(3) })),
          },
          overview: data.overview,
          page: 1,
          limit: filters.limit,
          mode: filters.mode,
          asOf: data.asOf,
        },
      };
    })
  );
}
