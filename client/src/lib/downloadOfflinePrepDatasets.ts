// Extracted from ./runOfflinePrep.ts
import { getErrorDetails } from "@shared/errorUtils";
import { type CachedEntity, db } from "./db";
import { ensureServiceWorker, type DatasetResult, type PrepProgress } from "./offlinePrepBuildPacks";
import type { beginOfflinePrepRun } from "./beginOfflinePrepRun";

export async function downloadOfflinePrepDatasets(
  { packs }: Pick<Extract<ReturnType<typeof beginOfflinePrepRun>, { done: false }>, "packs">,
  emit: (phase: PrepProgress["phase"], label: string) => void,
  results: DatasetResult[],
  companyId: number,
  errors: string[]
) {
  // Step 1: Service worker
  emit("sw", "Checking service worker…");
  try {
    await ensureServiceWorker();
  } catch {
    // Non-fatal
  }

  // Step 2: Download datasets
  emit("preparing", "Starting download…");

  for (const pack of packs) {
    for (const dataset of pack.datasets) {
      emit("preparing", `Downloading ${dataset.label}…`);
      try {
        const res = await fetch(dataset.endpoint, { credentials: "include" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        // Guard against HTML responses (e.g. SPA catch-all served instead of JSON)
        const ct = res.headers.get("content-type") ?? "";
        if (!ct.includes("json")) {
          // Non-fatal: some endpoints aren't relevant in factory-only mode
          results.push({ datasetId: dataset.id, label: dataset.label, packId: pack.id, success: true, count: 0 });
          continue;
        }

        const raw = await res.json();

        // Offline-error marker
        if (raw?.offline || raw?.error === "Offline") {
          throw new Error("App is already offline — cannot download");
        }

        const items = dataset.extractItems(raw, companyId);

        if (dataset.tableKey && db[dataset.tableKey]) {
          // Clear existing data for this company, then bulk-insert
          await (
            db as unknown as {
              [key: string]: { where: (arg0: "companyId") => { equals: (arg0: number) => { delete: () => unknown } } };
            }
          )[dataset.tableKey]
            .where("companyId")
            .equals(companyId)
            .delete();
          await (db as unknown as { [key: string]: { bulkPut: (arg0: CachedEntity[]) => unknown } })[
            dataset.tableKey
          ].bulkPut(items);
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
  }

  // Step 2b: Pre-warm lazy-loaded factory page JS chunks so they work offline
  // without needing a prior visit. Dynamic import() fetches the chunk; the
  // service worker caches it automatically via stale-while-revalidate.
  const pageChunks = [
    // ── Core factory pages ───────────────────────────────────────────────
    { label: "Dashboard", loader: () => import("@/pages/factory/dashboard/FactoryDashboard") },
    { label: "Daybook", loader: () => import("@/pages/factory/daybook/FactoryDaybook") },
    { label: "Suppliers", loader: () => import("@/pages/factory/factory-suppliers/FactorySuppliers") },
    { label: "Containers", loader: () => import("@/pages/factory/factory-containers/FactoryContainers") },
    { label: "Container Create", loader: () => import("@/pages/factory/container-create/FactoryContainerCreate") },
    // ── Stock & bales ────────────────────────────────────────────────────
    { label: "Stock Entry", loader: () => import("@/pages/factory/bale-stock-entry/BaleStockEntry") },
    { label: "Bale Products", loader: () => import("@/pages/baleproducts/BaleProducts") },
    { label: "Raw Stock", loader: () => import("@/pages/factory/production-raw-stock/ProductionRawStock") },
    { label: "Raw Materials Hub", loader: () => import("@/pages/factory/FactoryRawMaterialsHub") },
    { label: "Mix Batches", loader: () => import("@/pages/mixbatches/MixBatches") },
    { label: "Bales Hub", loader: () => import("@/pages/factory/bales-hub/FactoryBalesHub") },
    { label: "Bales History", loader: () => import("@/pages/factory/baleshistory/BalesHistory") },
    { label: "Bale Product History", loader: () => import("@/pages/factory/FactoryBaleProductHistory") },
    { label: "Bale Relabeling", loader: () => import("@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling") },
    { label: "Wipers Re-Entry", loader: () => import("@/pages/factory/wipersreentry/WipersReEntry") },
    { label: "Waste Dispatch", loader: () => import("@/pages/factory/wastedispatch/WasteDispatch") },
    // ── Inventory & stock queries ────────────────────────────────────────
    { label: "Location Inventory", loader: () => import("@/pages/factory/factorylocationinventory/FactoryLocationInventory") },
    { label: "Stock Query", loader: () => import("@/pages/StockQuery") },
    { label: "Stock Item Detail", loader: () => import("@/pages/factory/stock-item-detail/FactoryStockItemDetail") },
    { label: "Stock OTW", loader: () => import("@/pages/stockotw/StockOTW") },
    // ── Accounting ───────────────────────────────────────────────────────
    { label: "Accounts", loader: () => import("@/pages/factory/FactoryAccounts") },
    { label: "Vouchers", loader: () => import("@/pages/factory/ref-stock-transfer/FactoryVouchers") },
    { label: "Voucher Detail", loader: () => import("@/pages/voucher-detail/VoucherDetail") },
    { label: "New Voucher", loader: () => import("@/pages/accountingcreate/AccountingCreate") },
    { label: "Ledger Monthly", loader: () => import("@/pages/ledger-monthly-summary/LedgerMonthlySummary") },
    { label: "Ledger Vouchers", loader: () => import("@/pages/ledger-vouchers/LedgerVouchers") },
    // ── Sales & loadings ─────────────────────────────────────────────────
    { label: "Loadings Hub", loader: () => import("@/pages/factory/FactoryLoadingsHub") },
    { label: "Pending Loadings", loader: () => import("@/pages/factory/pendingloadings/FactoryPendingLoadings") },
    { label: "Container Scan", loader: () => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan") },
    { label: "Invoices", loader: () => import("@/pages/factory/factoryinvoices/FactoryInvoices") },
    { label: "Proformas", loader: () => import("@/pages/factory/factory-proformas/FactoryProformas") },
    { label: "Pending Invoices", loader: () => import("@/pages/factory/pending-invoices/FactoryPendingInvoices") },
    { label: "Customers", loader: () => import("@/pages/factory/factorycustomers/FactoryCustomers") },
    // ── People ───────────────────────────────────────────────────────────
    { label: "Workers", loader: () => import("@/pages/factory/workers-hub/FactoryWorkersHub") },
    { label: "Employees", loader: () => import("@/pages/factory/employees/FactoryEmployees") },
    // ── Intelligence ─────────────────────────────────────────────────────
    { label: "KPIs", loader: () => import("@/pages/factory/kpis/FactoryKpis") },
    { label: "Alerts", loader: () => import("@/pages/factory/FactoryAlerts") },
    { label: "Waste Intelligence", loader: () => import("@/pages/factory/waste/FactoryWaste") },
    { label: "Production Summary", loader: () => import("@/pages/factory/production-summary/ProductionSummary") },
    // ── Reports & tools ──────────────────────────────────────────────────
    { label: "Supplier Report", loader: () => import("@/pages/factory/FactorySupplierReport") },
    { label: "Supplier Statement", loader: () => import("@/pages/factory/supplier-statement/FactorySupplierStatement") },
    { label: "Barcode Lookup", loader: () => import("@/pages/barcodelookup/BarcodeLookup") },
    { label: "Import", loader: () => import("@/pages/factory/factoryimport/FactoryImport") },
    { label: "Factory Settings", loader: () => import("@/pages/factory/factorysettings/FactorySettings") },
  ];
  return { pageChunks };
}
