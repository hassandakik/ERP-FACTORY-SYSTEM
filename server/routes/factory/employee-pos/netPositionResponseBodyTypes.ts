// Extracted from ./netPositionResponseBody.ts — the input type of buildFactoryNetPositionBody.
import type { computeNetPositionSupplierBalances } from "./netPositionSupplierBalances";
import type { loadNetPositionLedgerBalances } from "./netPositionLedgerBalances";
import type { classifyFactoryNetPositionLedger } from "../../../services/factory/employee-pos/netPositionLedgerClassification";
import type { loadFactoryNetPositionPipeline } from "./netPositionPipeline";
import type { computeFactoryNetPositionTotals } from "./netPositionTotals";

type ClassifyFactoryNetPositionLedgerResult = Awaited<ReturnType<typeof classifyFactoryNetPositionLedger>>;
type ComputeFactoryNetPositionTotalsResult = Awaited<ReturnType<typeof computeFactoryNetPositionTotals>>;
type ComputeNetPositionSupplierBalancesResult = Awaited<ReturnType<typeof computeNetPositionSupplierBalances>>;
type LoadFactoryNetPositionPipelineResult = Awaited<ReturnType<typeof loadFactoryNetPositionPipeline>>;
type LoadNetPositionLedgerBalancesResult = Awaited<ReturnType<typeof loadNetPositionLedgerBalances>>;

/** Everything buildFactoryNetPositionBody reads, typed from the loaders and calculators that produce it. */
export type FactoryNetPositionBodyInput = {
  baleInventoryValue: ComputeFactoryNetPositionTotalsResult["baleInventoryValue"];
  rawMaterialStockValue: LoadFactoryNetPositionPipelineResult["rawMaterialStockValue"];
  selectedBalanceOnTableValue: ComputeFactoryNetPositionTotalsResult["selectedBalanceOnTableValue"];
  stockOtwValue: LoadFactoryNetPositionPipelineResult["stockOtwValue"];
  verifiedTotal: LoadFactoryNetPositionPipelineResult["verifiedTotal"];
  loadingTotal: LoadFactoryNetPositionPipelineResult["loadingTotal"];
  verifiedOrders: LoadFactoryNetPositionPipelineResult["verifiedOrders"];
  loadingOrders: LoadFactoryNetPositionPipelineResult["loadingOrders"];
  fxGainUsd: ComputeFactoryNetPositionTotalsResult["fxGainUsd"];
  fxGainBreakdown: ComputeFactoryNetPositionTotalsResult["fxGainBreakdown"];
  cleanLedgerForUs: ComputeFactoryNetPositionTotalsResult["cleanLedgerForUs"];
  round2: (n: number) => number;
  customerDrItems: ComputeFactoryNetPositionTotalsResult["customerDrItems"];
  supplierItems: ComputeNetPositionSupplierBalancesResult["supplierItems"];
  prepaidRent: ComputeFactoryNetPositionTotalsResult["prepaidRent"];
  employeeReceivableItems: ComputeFactoryNetPositionTotalsResult["employeeReceivableItems"];
  workerAdvancesValue: ComputeFactoryNetPositionTotalsResult["workerAdvancesValue"];
  ledgerOnUs: ClassifyFactoryNetPositionLedgerResult["ledgerOnUs"];
  fxLossUsd: ComputeFactoryNetPositionTotalsResult["fxLossUsd"];
  fxLossBreakdown: ComputeFactoryNetPositionTotalsResult["fxLossBreakdown"];
  employeeSalariesPayable: ComputeFactoryNetPositionTotalsResult["employeeSalariesPayable"];
  customerCrItems: ComputeFactoryNetPositionTotalsResult["customerCrItems"];
  rentPayable: ComputeFactoryNetPositionTotalsResult["rentPayable"];
  supplierLiabilitiesAtHistoricBasis: number;
  totalCustomerCr: ComputeFactoryNetPositionTotalsResult["totalCustomerCr"];
  asOf: string;
  fxAgentWallets: LoadNetPositionLedgerBalancesResult["fxAgentWallets"];
  fxAgentWalletWarnings: LoadNetPositionLedgerBalancesResult["fxAgentWalletWarnings"];
  forUsTotal: ComputeFactoryNetPositionTotalsResult["forUsTotal"];
  onUsTotal: ComputeFactoryNetPositionTotalsResult["onUsTotal"];
  netPosition: ComputeFactoryNetPositionTotalsResult["netPosition"];
  totalSupplierLiabilities: ComputeNetPositionSupplierBalancesResult["totalSupplierLiabilities"];
  supplierFxGainUsd: number;
  supplierFxLossUsd: number;
  walletFxGainUsd: ComputeFactoryNetPositionTotalsResult["walletFxGainUsd"];
  walletFxLossUsd: ComputeFactoryNetPositionTotalsResult["walletFxLossUsd"];
  totalSupplierOverpayments: ComputeNetPositionSupplierBalancesResult["totalSupplierOverpayments"];
  valuationMode: LoadFactoryNetPositionPipelineResult["valuationMode"];
  cleanLedgerForUsTotal: ComputeFactoryNetPositionTotalsResult["cleanLedgerForUsTotal"];
  pendingOrders: LoadFactoryNetPositionPipelineResult["pendingOrders"];
  pendingTotal: LoadFactoryNetPositionPipelineResult["pendingTotal"];
  ledgerOnUsTotal: ClassifyFactoryNetPositionLedgerResult["ledgerOnUsTotal"];
};
