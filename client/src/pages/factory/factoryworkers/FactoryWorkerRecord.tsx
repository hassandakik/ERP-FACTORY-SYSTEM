import type { FactoryWorker } from "@shared/schema";

export type FactoryWorkerRecord = FactoryWorker & {
  payFrequency?: string | null;
  hourlyRate?: string | null;
  weeklySalary?: string | null;
  biWeeklySalary?: string | null;
  transportAllowance?: string | null;
  visaNumber?: string | null;
  visaExpiry?: string | null;
  workPermitNumber?: string | null;
  workPermitExpiry?: string | null;
  residentialPermit?: string | null;
  residentialPermitExpiry?: string | null;
  city?: string | null;
  country?: string | null;
  pendingAdvanceBalance?: string | null;
};
