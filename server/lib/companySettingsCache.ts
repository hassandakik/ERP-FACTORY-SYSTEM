/**
 * Keys of the 30-second settings caches (company and factory settings), and
 * the clear that a save runs on the instance that handled it. To clear them on
 * every instance use clearCompanySettingsCacheEverywhere.
 */
import { cache } from "./simpleCache";

export const COMPANY_SETTINGS_CACHE_MS = 30_000;

export const companySettingsCacheKey = (companyId: number) => `company_settings:${companyId}`;
export const factorySettingsCacheKey = (companyId: number) => `factory_settings:${companyId}`;

export function clearCompanySettingsCache(companyId: number): void {
  cache.del(companySettingsCacheKey(companyId));
  cache.del(factorySettingsCacheKey(companyId));
}

export function cachedCompanySettings<T>(companyId: number, load: () => Promise<T>): Promise<T> {
  return cache(companySettingsCacheKey(companyId), COMPANY_SETTINGS_CACHE_MS, load);
}
