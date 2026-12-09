export interface DirectRateReadSite {
  table: string;
  file: string;
  line: number;
}

export const RATE_OWNERS: string[];
export function findDirectRateReaders(): DirectRateReadSite[];
export function directRateReaderCounts(sites?: DirectRateReadSite[]): Record<string, number>;
