import { Switch, Route, Redirect } from "wouter";
import { legacyErpIntercompanyPaymentDestination } from "@/pages/intercompany/intercompanyLegacyNavigation";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useErpRouteGuards, type ErpRouteUser, type RouteComponent } from "./useErpRouteGuards";
import {
  AICommandCenter,
  AccountingCreate,
  AccountingToolbox,
  AccountingOpenItems,
  CashBankReconciliation,
  MonetaryFxAccounting,
  ErpInventoryAccounting,
  FactoryProductionAccounting,
  UnifiedRentalAccounting,
  GroupConsolidationAccounting,
  HistoricalAccounting,
  ProfessionalFinancialStatements,
  FiscalCloseReview,
  UnifiedAccountingDashboard,
  UnifiedAccountingRollout,
  Accounts,
  CostCenters,
  HistoricalOpenings,
  Agents,
  AiValidationPage,
  Analytics,
  ContainerDetailPage,
  ContainerVerification,
  ContainersOTW,
  ContainersPage,
  Dashboard,
  Daybook,
  EditSupplier,
  GITMockup,
  ImportStockItems,
  InventoryHub,
  LedgerMonthlySummary,
  LedgerVouchers,
  OffloadDetail,
  POImport,
  POS,
  POSImport,
  POSItemReplacement,
  POSPage,
  PartiesHub,
  Payroll,
  PurchaseOrderEdit,
  StockHub,
  StockItemDetail,
  SupplierProfitCheck,
  SupplierProformas,
  TrackingHub,
  TransactionJournal,
  VoucherDetail,
  LegacyVoucherEditRedirect,
  Vouchers,
} from "@/lazyPages";
import { erpStockReportAndAdminRoutes } from "./erpStockReportAndAdminRoutes";
import { renderRoute } from "./posTrackingRedirect";
const LinkedTradesEditor = lazy(() => import("@/pages/intercompany/LinkedTradesEditor"));
const IntercompanyLifecycle = lazy(() => import("@/pages/intercompany/IntercompanyLifecycle"));
const GlobalLedger = lazy(() => import("@/pages/agents/GlobalLedger"));
const ErpHelpTraining = lazy(() =>
  import("@/pages/help-training-workspaces/HelpTrainingWorkspaces").then((m) => ({ default: m.ErpHelpTraining }))
);
const TicketManagement = lazy(() => import("@/pages/ticket-management/TicketManagement"));
const BulkStockCorrection = lazy(() => import("@/pages/bulk-stock-correction/BulkStockCorrection"));
const ErpSupplierReturns = lazy(() => import("@/pages/factory/supplier-returns/FactorySupplierReturns"));

interface ErpRoutesProps {
  user: ErpRouteUser;
}

function LegacyIntercompanyPaymentRedirect() {
  return <Redirect replace to={legacyErpIntercompanyPaymentDestination()} />;
}

export function ErpRoutes({ user }: ErpRoutesProps) {
  const { erpAccess, effectiveRole, roleAllowed, canAccess, canAccessAny, G, R } = useErpRouteGuards(user);
  const renderRedirect = () => roleAllowed("/pos-item-replacement") && canAccess("pos") ? (
      <Route path="/pos-item-replacement" component={POSItemReplacement} />
    ) : (
      <Route path="/pos-item-replacement">
        <Redirect replace to="/tracking" />
      </Route>
    );
  const renderPartiesHub = () => canAccess("suppliers") || canAccess("customers") ? (
      <Route path="/parties">{() => <PartiesHub access={erpAccess} />}</Route>
    ) : (
      <Route path="/parties">
        <Redirect replace to="/tracking" />
      </Route>
    );
  const resolveCanAccessVouchersContainers = () => canAccess("vouchers") && canAccess("containers") && !["POS", "View Only"].includes(effectiveRole);
  const renderPOSPage = () => canAccess("pos") ? <Route path="/pos">{() => <POSPage />}</Route> : renderRoute();
  const renderInventoryHub = () => canAccessAny(["location_inventory", "stock_otw", "containers"]) ? (
      <Route path="/inventory">{() => <InventoryHub access={erpAccess} />}</Route>
    ) : (
      <Route path="/inventory">
        <Redirect replace to="/tracking" />
      </Route>
    );
  const renderStockHub = () => canAccessAny(["stock_items", "stock_query", "stock_otw"]) ? (
      <Route path="/stock">{() => <StockHub access={erpAccess} />}</Route>
    ) : (
      <Route path="/stock">
        <Redirect replace to="/tracking" />
      </Route>
    );
  return (
    <Switch>
      <Route path="/tickets/new">{() => <TicketManagement sourceMode="erp" />}</Route>
      <Route path="/tickets">{() => <TicketManagement sourceMode="erp" />}</Route>
      <Route path="/">{() => (roleAllowed("/") ? <ContainersOTW /> : <Redirect replace to="/tracking" />)}</Route>
      <Route path="/tracking" component={TrackingHub} />
      <Route path="/help-training">{() => <ErpHelpTraining user={user} />}</Route>
      {R("/financial-overview", canAccess("dashboard"), Dashboard)}
      {R("/supplier-returns", canAccess("suppliers"), ErpSupplierReturns)}
      {R("/bulk-stock-correction", canAccess("vouchers"), BulkStockCorrection)}
      {renderPOSPage()}
      {canAccess("pos") ? (
        <Route path="/pos/edit/:id">{(params) => <POS editVoucherId={params.id} />}</Route>
      ) : (
        <Route path="/pos/edit/:id">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {renderRedirect()}
      {renderInventoryHub()}
      {renderStockHub()}
      {canAccess("location_inventory") ? (
        <Route path="/location-inventory">
          <Redirect replace to="/inventory?tab=by-location" />
        </Route>
      ) : (
        <Route path="/location-inventory">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {canAccess("stock_items") ? (
        <Route path="/stock-items">
          <Redirect replace to="/stock?tab=items" />
        </Route>
      ) : (
        <Route path="/stock-items">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {canAccess("stock_otw") ? (
        <Route path="/stock-otw">
          <Redirect replace to="/inventory?tab=on-the-way" />
        </Route>
      ) : (
        <Route path="/stock-otw">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {R("/mock-containers-otw", true, ContainersOTW as RouteComponent)}
      {R("/containers-otw", true, ContainersOTW as RouteComponent)}
      {R("/mock-git", true, GITMockup as RouteComponent)}
      {R("/git", true, GITMockup as RouteComponent)}

      {G("/containers/:containerId/verification", "containers", ContainerVerification)}
      {G("/containers/:id", "containers", ContainerDetailPage)}
      {G("/containers", "containers", ContainersPage)}
      {canAccess("containers") ? (
        <Route path="/sold-containers">
          <Redirect replace to="/containers" />
        </Route>
      ) : (
        <Route path="/sold-containers">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {G("/offloads/:id", "containers", OffloadDetail)}
      {G("/po-import", "containers", POImport)}
      {R(
        "/intercompany/linked-trades",
        canAccess("containers") && !["POS", "View Only"].includes(effectiveRole),
        LinkedTradesEditor
      )}
      {R(
        "/intercompany/payments",
        resolveCanAccessVouchersContainers(),
        LegacyIntercompanyPaymentRedirect
      )}
      {/* Destination ERP may still need the dedicated receipt/linked-PO route.
          Keep these permission-gated compatibility routes until the ERP
          container details have a matching receiving workflow. */}
      {R(
        "/intercompany/lifecycle",
        canAccess("containers") && !["POS", "View Only"].includes(effectiveRole),
        IntercompanyLifecycle
      )}
      {R("/ai-validation", true, AiValidationPage)}
      {R("/ai-command-center", true, AICommandCenter)}
      {G("/pos-import", "pos", POSImport)}
      <Route path="/agents" component={Agents} />
      {G("/global-ledger", "accounts", GlobalLedger)}
      {G("/analytics", "analytics", Analytics)}

      {R("/accounts/historical-openings", canAccess("accounts"), HistoricalOpenings)}
      {G("/accounts", "accounts", Accounts)}
      {R("/accounting/toolbox", true, AccountingToolbox)}
      {R("/accounting/open-items", true, AccountingOpenItems)}
      {R("/accounting/cash-bank", true, CashBankReconciliation)}
      {R("/accounting/monetary-fx", true, MonetaryFxAccounting)}
      {R("/accounting/erp-inventory", true, ErpInventoryAccounting)}
      {R("/accounting/factory-production", true, FactoryProductionAccounting)}
      {R("/accounting/rentals", true, UnifiedRentalAccounting)}
      {R("/accounting/consolidation", true, GroupConsolidationAccounting)}
      {R("/accounting/history", true, HistoricalAccounting)}
      {R("/accounting/statements", true, ProfessionalFinancialStatements)}
      {R("/accounting/fiscal-review", true, FiscalCloseReview)}
      {R("/accounting/dashboard", true, UnifiedAccountingDashboard)}
      {R("/accounting/rollout", true, UnifiedAccountingRollout)}
      {R("/cost-centers", canAccess("accounts"), CostCenters)}
      {canAccess("accounts") ? (
        <Route path="/ledger-monthly/:accountId" component={LedgerMonthlySummary} />
      ) : (
        <Route path="/ledger-monthly/:accountId">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {canAccess("accounts") ? (
        <Route path="/ledger-vouchers/:accountId/:year/:month" component={LedgerVouchers} />
      ) : (
        <Route path="/ledger-vouchers/:accountId/:year/:month">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {renderPartiesHub()}
      {canAccess("suppliers") ? (
        <Route path="/suppliers">
          <Redirect replace to="/parties?tab=suppliers" />
        </Route>
      ) : (
        <Route path="/suppliers">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {canAccess("customers") ? (
        <Route path="/customers">
          <Redirect replace to="/parties?tab=customers" />
        </Route>
      ) : (
        <Route path="/customers">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {G("/suppliers/:supplierId/proformas", "suppliers", SupplierProformas)}
      {G("/suppliers/:id/edit", "suppliers", EditSupplier)}
      {G("/supplier-profit-check", "suppliers", SupplierProfitCheck)}

      {canAccess("vouchers") ? (
        <Route path="/vouchers">{() => <Vouchers />}</Route>
      ) : (
        <Route path="/vouchers">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {/* Retired separate edit page: old links redirect to the editor Daybook opens. */}
      {G("/vouchers/:id/edit", "vouchers", LegacyVoucherEditRedirect)}
      {G("/purchase-orders/:id/edit", "vouchers", PurchaseOrderEdit)}
      {canAccess("vouchers") ? (
        <Route path="/voucher-detail/:voucherId" component={VoucherDetail} />
      ) : (
        <Route path="/voucher-detail/:voucherId">
          <Redirect replace to="/tracking" />
        </Route>
      )}

      {canAccess("daybook") ? (
        <Route path="/daybook">{() => <Daybook user={user} />}</Route>
      ) : (
        <Route path="/daybook">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {R("/transaction-journal", canAccess("daybook"), TransactionJournal)}
      {G("/payroll", "payroll", Payroll)}
      {G("/create", "create", AccountingCreate)}

      {G("/import-stock-items", "stock_items", ImportStockItems)}
      {canAccess("stock_query") ? (
        <Route path="/stock-query/:id" component={StockItemDetail} />
      ) : (
        <Route path="/stock-query/:id">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {erpStockReportAndAdminRoutes({ canAccess, erpAccess, G, R })}
    </Switch>
  );
}
