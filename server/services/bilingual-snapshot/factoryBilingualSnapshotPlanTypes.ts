export interface FactoryBilingualSnapshotPlanRow {
  table: string;
  arabicColumn: string;
  missing: number;
  resolvable: number;
  orphaned: number;
  finalized: number;
}

export interface FactoryBilingualSnapshotPlan {
  companyId: number;
  totals: { missing: number; resolvable: number; orphaned: number; finalized: number };
  targets: FactoryBilingualSnapshotPlanRow[];
}
