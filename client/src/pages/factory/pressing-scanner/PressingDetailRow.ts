// Extracted from ./pressingReportClient.ts
export interface PressingDetailRow {
  id: number;
  referenceNumber: string;
  articleCode: string | null;
  productName: string | null;
  weightKg: string;
  machineId: number;
  machineName: string;
  operatorUserId: string;
  operatorName: string | null;
  shiftId: number | null;
  productionDate: string;
  confirmedAt: string;
  deviceCapturedAt: string | null;
  voidedAt: string | null;
  canReturn?: boolean;
  timezoneName: string;
  secondsSincePrevious: string | null;
}
