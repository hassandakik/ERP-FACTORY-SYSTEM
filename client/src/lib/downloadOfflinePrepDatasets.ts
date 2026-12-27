// Extracted from ./runOfflinePrep.ts
import { getErrorDetails } from "@shared/errorUtils";
import { db } from "./db";
import { ensureServiceWorker, type DatasetResult, type PrepProgress } from "./offlinePrepBuildPacks";
import type { beginOfflinePrepRun } from "./beginOfflinePrepRun";
import { panelsText } from "@/i18n/catalog/panels";

export async function downloadOfflinePrepDatasets(
  { packs }: Pick<Extract<ReturnType<typeof beginOfflinePrepRun>, { done: false }>, "packs">,
  emit: (phase: PrepProgress["phase"], label: string) => void,
  results: DatasetResult[],
  companyId: number,
  errors: string[]
) {
  // Step 1: Service worker
  emit("sw", panelsText("panels.checkingServiceWorker"));
  try {
    await ensureServiceWorker();
  } catch {
    // Non-fatal
  }

  // Step 2: Download datasets
  emit("preparing", panelsText("panels.startingDownload"));

  for (const pack of packs) {
    for (const dataset of pack.datasets) {
      await downloadDataset(pack, dataset, companyId, { emit, results, errors });
    }
  }

  const pageChunks = offlineFactoryPages;
  return { pageChunks };
}

async function downloadDataset(
  pack: Parameters<typeof downloadOfflinePrepDatasets>[0]["packs"][number],
  dataset: Parameters<typeof downloadOfflinePrepDatasets>[0]["packs"][number]["datasets"][number],
  companyId: number,
  report: { emit: Parameters<typeof downloadOfflinePrepDatasets>[1]; results: DatasetResult[]; errors: string[] }
) {
  const { emit, results, errors } = report;
  emit("preparing", panelsText("panels.downloading", { label: dataset.label }));
  try {
    const res = await fetch(dataset.endpoint, { credentials: "include" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    // Guard against HTML responses (e.g. SPA catch-all served instead of JSON)
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("json")) {
      // Non-fatal: some endpoints aren't relevant in factory-only mode
      results.push({ datasetId: dataset.id, label: dataset.label, packId: pack.id, success: true, count: 0 });
      return;
    }

    const raw = await res.json();

    // Offline-error marker
    if (raw?.offline || raw?.error === "Offline") {
      throw new Error("App is already offline — cannot download");
    }

    const items = dataset.extractItems(raw, companyId);

    if (dataset.tableKey && db[dataset.tableKey]) {
      // Clear existing data for this company, then bulk-insert
      await db[dataset.tableKey].where("companyId").equals(companyId).delete();
      await db[dataset.tableKey].bulkPut(items);
    } else {
      // Save as offlinePackages blob
      const existing = await db.offlinePackages.where("key").equals(`pkg_${dataset.id}_${companyId}`).first();
      const pkg = {
        key: `pkg_${dataset.id}_${companyId}`,
        entityType: dataset.id,
        companyId,
        data: JSON.stringify(items.map((e) => JSON.parse(e.data))),
        downloadedAt: Date.now(),
        expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
        version: (existing?.version ?? 0) + 1,
      };
      if (existing?.id) {
        await db.offlinePackages.update(existing.id, pkg);
      } else {
        await db.offlinePackages.add(pkg);
      }
    }

    results.push({
      datasetId: dataset.id,
      label: dataset.label,
      packId: pack.id,
      success: true,
      count: items.length,
    });
  } catch (e) {
    const msg = `${dataset.label}: ${getErrorDetails(e).optionalMessage ?? "Unknown error"}`;
    errors.push(msg);
    results.push({
      datasetId: dataset.id,
      label: dataset.label,
      packId: pack.id,
      success: false,
      count: 0,
      error: getErrorDetails(e).optionalMessage,
    });
  }
}

// Step 2b: Pre-warm lazy-loaded factory page JS chunks so they work offline
// without needing a prior visit. Dynamic import() fetches the chunk; the
// service worker caches it automatically via stale-while-revalidate.
const offlineFactoryPages = [
  // ── Core factory pages ───────────────────────────────────────────────
  {
    get label() {
      return panelsText("panels.dashboard");
    },
    loader: () => import("@/pages/factory/dashboard/FactoryDashboard"),
  },
  {
    get label() {
      return panelsText("panels.daybook");
    },
    loader: () => import("@/pages/factory/daybook/FactoryDaybook"),
  },
  {
    get label() {
      return panelsText("panels.suppliers");
    },
    loader: () => import("@/pages/factory/factory-suppliers/FactorySuppliers"),
  },
  {
    get label() {
      return panelsText("panels.containers");
    },
    loader: () => import("@/pages/factory/factory-containers/FactoryContainers"),
  },
  {
    get label() {
      return panelsText("panels.containerCreate");
    },
    loader: () => import("@/pages/factory/container-create/FactoryContainerCreate"),
  },
  // ── Stock & bales ────────────────────────────────────────────────────
  {
    get label() {
      return panelsText("panels.stockEntry");
    },
    loader: () => import("@/pages/factory/bale-stock-entry/BaleStockEntry"),
  },
  {
    get label() {
      return panelsText("panels.baleProducts");
    },
    loader: () => import("@/pages/baleproducts/BaleProducts"),
  },
  {
    get label() {
      return panelsText("panels.rawStock");
    },
    loader: () => import("@/pages/factory/production-raw-stock/ProductionRawStock"),
  },
  {
    get label() {
      return panelsText("panels.rawMaterialsHub");
    },
    loader: () => import("@/pages/factory/FactoryRawMaterialsHub"),
  },
  {
    get label() {
      return panelsText("panels.mixBatches");
    },
    loader: () => import("@/pages/mixbatches/MixBatches"),
  },
  {
    get label() {
      return panelsText("panels.balesHub");
    },
    loader: () => import("@/pages/factory/bales-hub/FactoryBalesHub"),
  },
  {
    get label() {
      return panelsText("panels.balesHistory");
    },
    loader: () => import("@/pages/factory/baleshistory/BalesHistory"),
  },
  {
    get label() {
      return panelsText("panels.baleProductHistory");
    },
    loader: () => import("@/pages/factory/FactoryBaleProductHistory"),
  },
  {
    get label() {
      return panelsText("panels.baleRelabeling");
    },
    loader: () => import("@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling"),
  },
  {
    get label() {
      return panelsText("panels.wipersReEntry");
    },
    loader: () => import("@/pages/factory/wipersreentry/WipersReEntry"),
  },
  {
    get label() {
      return panelsText("panels.wasteDispatch");
    },
    loader: () => import("@/pages/factory/WasteDispatchOptimized"),
  },
  // ── Inventory & stock queries ────────────────────────────────────────
  {
    get label() {
      return panelsText("panels.locationInventory");
    },
    loader: () => import("@/pages/factory/factory-location-inventory/FactoryLocationInventory"),
  },
  {
    get label() {
      return panelsText("panels.stockQuery");
    },
    loader: () => import("@/pages/StockQuery"),
  },
  {
    get label() {
      return panelsText("panels.stockItemDetail");
    },
    loader: () => import("@/pages/factory/stock-item-detail/FactoryStockItemDetail"),
  },
  {
    get label() {
      return panelsText("panels.stockOtw");
    },
    loader: () => import("@/pages/stockotw/StockOTW"),
  },
  // ── Accounting ───────────────────────────────────────────────────────
  {
    get label() {
      return panelsText("panels.accounts");
    },
    loader: () => import("@/pages/factory/FactoryAccounts"),
  },
  {
    get label() {
      return panelsText("panels.vouchers");
    },
    loader: () => import("@/pages/factory/ref-stock-transfer/FactoryVouchers"),
  },
  {
    get label() {
      return panelsText("panels.voucherDetail");
    },
    loader: () => import("@/pages/voucher-detail/VoucherDetail"),
  },
  {
    get label() {
      return panelsText("panels.newVoucher");
    },
    loader: () => import("@/pages/accountingcreate/AccountingCreate"),
  },
  {
    get label() {
      return panelsText("panels.ledgerMonthly");
    },
    loader: () => import("@/pages/ledger-monthly-summary/LedgerMonthlySummary"),
  },
  {
    get label() {
      return panelsText("panels.ledgerVouchers");
    },
    loader: () => import("@/pages/ledger-vouchers/LedgerVouchers"),
  },
  // ── Sales & loadings ─────────────────────────────────────────────────
  {
    get label() {
      return panelsText("panels.loadingsHub");
    },
    loader: () => import("@/pages/factory/FactoryLoadingsHub"),
  },
  {
    get label() {
      return panelsText("panels.pendingLoadings");
    },
    loader: () => import("@/pages/factory/pendingloadings/FactoryPendingLoadings"),
  },
  {
    get label() {
      return panelsText("panels.containerScan");
    },
    loader: () => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan"),
  },
  {
    get label() {
      return panelsText("panels.invoices");
    },
    loader: () => import("@/pages/factory/factoryinvoices/FactoryInvoices"),
  },
  {
    get label() {
      return panelsText("panels.proformas");
    },
    loader: () => import("@/pages/factory/factory-proformas/FactoryProformas"),
  },
  {
    get label() {
      return panelsText("panels.pendingInvoices");
    },
    loader: () => import("@/pages/factory/pending-invoices/FactoryPendingInvoices"),
  },
  {
    get label() {
      return panelsText("panels.customers");
    },
    loader: () => import("@/pages/factory/factorycustomers/FactoryCustomers"),
  },
  // ── People ───────────────────────────────────────────────────────────
  {
    get label() {
      return panelsText("panels.workers");
    },
    loader: () => import("@/pages/factory/workers-hub/FactoryWorkersHub"),
  },
  {
    get label() {
      return panelsText("panels.employees");
    },
    loader: () => import("@/pages/factory/employees/FactoryEmployees"),
  },
  // ── Intelligence ─────────────────────────────────────────────────────
  { label: "KPIs", loader: () => import("@/pages/factory/kpis/FactoryKpis") },
  {
    get label() {
      return panelsText("panels.alerts");
    },
    loader: () => import("@/pages/factory/FactoryAlerts"),
  },
  {
    get label() {
      return panelsText("panels.wasteIntelligence");
    },
    loader: () => import("@/pages/factory/waste/FactoryWaste"),
  },
  {
    get label() {
      return panelsText("panels.productionSummary");
    },
    loader: () => import("@/pages/factory/production-summary/ProductionSummary"),
  },
  // ── Reports & tools ──────────────────────────────────────────────────
  {
    get label() {
      return panelsText("panels.supplierReport");
    },
    loader: () => import("@/pages/factory/FactorySupplierReport"),
  },
  {
    get label() {
      return panelsText("panels.supplierStatement");
    },
    loader: () => import("@/pages/factory/supplier-statement/FactorySupplierStatement"),
  },
  {
    get label() {
      return panelsText("panels.barcodeLookup");
    },
    loader: () => import("@/pages/barcodelookup/BarcodeLookup"),
  },
  {
    get label() {
      return panelsText("panels.import");
    },
    loader: () => import("@/pages/factory/factoryimport/FactoryImport"),
  },
  {
    get label() {
      return panelsText("panels.factorySettings");
    },
    loader: () => import("@/pages/factory/factorysettings/FactorySettings"),
  },
];
