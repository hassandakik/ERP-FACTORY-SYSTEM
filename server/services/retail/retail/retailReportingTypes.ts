// Extracted from ./retailReporting.ts
export interface RetailReportFilters {
  companyId: number;
  from: Date;
  to: Date;
  locationId?: number;
  slowMovingDays?: number;
  limit?: number;
}
