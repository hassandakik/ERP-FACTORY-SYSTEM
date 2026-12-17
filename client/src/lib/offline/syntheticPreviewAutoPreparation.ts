import type { CompanyType } from "@/contracts/sessionContracts";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { browserDeviceKey, type BrowserActor } from "./browserOutbox";
import { getOfflineReadGrant, getVerifiedOfflineReadScope, unlockVerifiedOfflineReadVault } from "./offlineReadCache";
import { saveOfflinePreparationSelections } from "./offlinePreparationSelections";
import { prepareSavedWorkspaceAssets } from "./prepareSavedWorkspaceAssets";
import { prepareSelectedDaybookPages } from "./prepareSelectedDaybookPages";
import { prepareSelectedInventoryPages } from "./prepareSelectedInventoryPages";
import { prepareSelectedSalesDetailPages } from "./prepareSelectedSalesDetailPages";
import { prepareSelectedSingleCaptures } from "./prepareSelectedSingleCaptures";
import { prepareSelectedStockItemPages } from "./prepareSelectedStockItemPages";
import { runScopedOfflinePrep } from "./scopedOfflinePrep";
import { offlineApi } from "@/lib/api/offlineEndpoints";

type PreviewMarker = {
  syntheticOnly: true;
  businessDate: string;
  locationId: number;
  stockItemId: number;
  accountId: number;
  supplierId: number;
  companyCodes: string[];
};

type SealedDevicePassphrase = { version: 1; iv: string; body: string };
const running = new Map<string, Promise<boolean>>();

function actorKey(actor: BrowserActor): string {
  return JSON.stringify([actor.companyId, actor.userId]);
}

function storageKey(actor: BrowserActor): string {
  return `erp:synthetic-preview-device-vault:${actorKey(actor)}`;
}

function bytes(value: string): Uint8Array<ArrayBuffer> {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

function encoded(value: ArrayBuffer | Uint8Array): string {
  const data = value instanceof Uint8Array ? value : new Uint8Array(value);
  let raw = "";
  for (const byte of data) raw += String.fromCharCode(byte);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function additionalData(actor: BrowserActor): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`synthetic-phone-preview-v1:${actorKey(actor)}`);
}

export async function syntheticPreviewDevicePassphrase(actor: BrowserActor): Promise<string | null> {
  const saved = localStorage.getItem(storageKey(actor));
  if (!saved) return null;
  try {
    const value = JSON.parse(saved) as SealedDevicePassphrase;
    if (value.version !== 1 || typeof value.iv !== "string" || typeof value.body !== "string") return null;
    const device = await browserDeviceKey(actor);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(value.iv), additionalData: additionalData(actor) },
      device.key,
      bytes(value.body)
    );
    const passphrase = new TextDecoder().decode(plain);
    return passphrase.length >= 32 ? passphrase : null;
  } catch {
    return null;
  }
}

async function enrolledDevicePassphrase(actor: BrowserActor): Promise<string> {
  const current = await syntheticPreviewDevicePassphrase(actor);
  if (current) return current;
  const device = await browserDeviceKey(actor);
  const passphrase = encoded(crypto.getRandomValues(new Uint8Array(32)));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(actor) },
    device.key,
    new TextEncoder().encode(passphrase)
  );
  localStorage.setItem(storageKey(actor), JSON.stringify({ version: 1, iv: encoded(iv), body: encoded(body) }));
  return passphrase;
}

async function previewMarker(): Promise<PreviewMarker | null> {
  try {
    const response = await fetch(offlineApi.phonePreviewVersion, { credentials: "include", cache: "no-store" });
    if (!response.ok || response.redirected) return null;
    const value = (await response.json()) as Partial<PreviewMarker>;
    if (
      value.syntheticOnly !== true ||
      typeof value.businessDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.businessDate) ||
      !Number.isSafeInteger(value.locationId) ||
      !Number.isSafeInteger(value.stockItemId) ||
      !Number.isSafeInteger(value.accountId) ||
      !Number.isSafeInteger(value.supplierId) ||
      !Array.isArray(value.companyCodes) ||
      value.companyCodes.length !== 2 ||
      value.companyCodes.some((code) => typeof code !== "string" || !/^[A-Z0-9_-]+$/.test(code))
    )
      return null;
    return value as PreviewMarker;
  } catch {
    return null;
  }
}

function installSelections(actor: BrowserActor, marker: PreviewMarker) {
  const date = marker.businessDate;
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const monthStart = `${date.slice(0, 7)}-01`;
  saveOfflinePreparationSelections(
    actor,
    { enabled: true, startDate: date, endDate: date, sort: "desc", hideHistoricalOtw: false, pageSize: 100 },
    { enabled: true, locationId: marker.locationId, pageSize: 100 },
    { enabled: true, search: "", active: "all", pageSize: 100 },
    {
      enabled: true,
      startDate: monthStart,
      endDate: date,
      locationIds: [marker.locationId],
      stockGroupIds: [],
      search: "",
      pageSize: 100,
    },
    {
      containers: true,
      accounts: true,
      parties: true,
      posCustomers: false,
      priceListLocationId: marker.locationId,
      combinedInventory: true,
      netPositionToDate: date,
      netProfitStartDate: monthStart,
      netProfitEndDate: date,
      supplierProfit: {
        supplierId: marker.supplierId,
        groupId: null,
        startDate: monthStart,
        endDate: date,
        grouping: "daily",
      },
      salesComparison: { companyCodes: marker.companyCodes, startDate: monthStart, endDate: date },
      salesSummary: {
        startDate: monthStart,
        endDate: date,
        grouping: "daily",
        mergeView: false,
        profitFilter: "all",
        search: "",
        locationIds: [marker.locationId],
        stockGroupIds: [],
      },
      openingStockLocationIds: [marker.locationId],
      transferHistory: { startDate: monthStart, endDate: date },
      stockInSales: {
        startDate: monthStart,
        endDate: date,
        grouping: "daily",
        locationIds: [marker.locationId],
        stockGroupIds: [],
        search: "",
      },
      itemMarket: { startDate: monthStart, endDate: date, stockGroupNames: [], search: "" },
      stockQueryPage: { page: 1, pageSize: 100, search: "" },
      offloadSearch: "synthetic",
      locationStockMovements: { locationId: marker.locationId, stockItemId: marker.stockItemId, year, month },
      ledgerMonthly: { accountId: marker.accountId, year },
      ledgerPeriod: { accountId: marker.accountId, year, month },
      posDaybook: { locationId: marker.locationId, date },
    }
  );
}

async function prepare(actor: BrowserActor, companyType: CompanyType): Promise<boolean> {
  const marker = await previewMarker();
  if (!marker) return false;
  const passphrase = await enrolledDevicePassphrase(actor);
  const readyKey = `erp:synthetic-preview-ready:${actorKey(actor)}`;
  const prior = await getOfflineReadGrant(actor);
  if (
    localStorage.getItem(readyKey) &&
    prior?.status === "ready" &&
    prior.expiresAt > Date.now() &&
    (await unlockVerifiedOfflineReadVault(passphrase))
  ) {
    window.dispatchEvent(new CustomEvent("erp:synthetic-preview-ready", { detail: { companyId: actor.companyId } }));
    return true;
  }
  installSelections(actor, marker);
  const result = await runScopedOfflinePrep(
    actor.companyId,
    () => {
      /* Automatic preview preparation runs silently and reports no progress. */
    },
    companyType,
    passphrase
  );
  if (result.phase !== "done") return false;
  const current = getVerifiedOfflineReadScope();
  if (!current || current.companyId !== actor.companyId || current.userId !== actor.userId) return false;
  await prepareSelectedDaybookPages(current);
  await prepareSelectedInventoryPages(current);
  await prepareSelectedStockItemPages(current);
  await prepareSelectedSalesDetailPages(current);
  await prepareSelectedSingleCaptures(current);
  await prepareSavedWorkspaceAssets();
  if (captureCompanyReadSnapshot().companyId !== actor.companyId) return false;
  localStorage.setItem(readyKey, String(Date.now()));
  window.dispatchEvent(new CustomEvent("erp:synthetic-preview-ready", { detail: { companyId: actor.companyId } }));
  return true;
}

/** Preview-only: the runtime marker is served only by the isolated synthetic
 * harness. A production server cannot opt into this through a client flag. */
export function startSyntheticPreviewAutoPreparation(actor: BrowserActor, companyType: CompanyType): Promise<boolean> {
  const key = actorKey(actor);
  const existing = running.get(key);
  if (existing) return existing;
  const task = prepare(actor, companyType).finally(() => running.delete(key));
  running.set(key, task);
  return task;
}
