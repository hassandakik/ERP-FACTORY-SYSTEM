// Extracted from ./CommandPalette.tsx to keep that module under the source-size cap.
import {
  Archive,
  ArrowLeftRight,
  BarChart3,
  Box,
  Calendar,
  FileText,
  HardHat,
  PieChart,
  Settings,
  Ship,
  Truck,
  Users,
} from "lucide-react";
import { pageDescription, type PageEntry } from "./CommandPaletteDESCRIPTIONS";
import { panelsText } from "@/i18n/catalog/panels";

/** Factory hub tab entries — each tab in a hub page gets its own searchable entry. */
export const FACTORY_HUB_TABS: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.bales");
    },
    get description() {
      return panelsText("panels.allBaleStock");
    },
    path: "/factory/bales-hub?tab=history",
    icon: Box,
  },
  {
    get label() {
      return panelsText("panels.barcodeLookup");
    },
    get description() {
      return panelsText("panels.lookUpBalesBy");
    },
    path: "/factory/bales-hub?tab=barcode",
    icon: Archive,
  },
  {
    get label() {
      return panelsText("panels.baleProducts");
    },
    get description() {
      return pageDescription("/factory/bale-products");
    },
    path: "/factory/bales-hub?tab=products",
    icon: Box,
  },
  {
    get label() {
      return panelsText("panels.proformas");
    },
    get description() {
      return panelsText("panels.proformaInvoices");
    },
    path: "/factory/invoicing?tab=proformas",
    icon: FileText,
  },
  {
    get label() {
      return panelsText("panels.invoices");
    },
    get description() {
      return panelsText("panels.finalizedFactoryInvoices");
    },
    path: "/factory/invoicing?tab=invoices",
    icon: FileText,
  },
  {
    get label() {
      return panelsText("panels.containerLoadings");
    },
    get description() {
      return panelsText("panels.manageContainerLoadings");
    },
    path: "/factory/sales/loadings?tab=loadings",
    icon: Ship,
  },
  {
    get label() {
      return panelsText("panels.pendingLoadings");
    },
    get description() {
      return panelsText("panels.loadingsPendingConfirmation");
    },
    path: "/factory/sales/loadings?tab=pending",
    icon: Ship,
  },
  {
    get label() {
      return panelsText("panels.payroll");
    },
    get description() {
      return panelsText("panels.workersAndEmployeesPayroll");
    },
    path: "/factory/payroll-hub",
    icon: HardHat,
  },
  {
    get label() {
      return panelsText("panels.workers");
    },
    get description() {
      return panelsText("panels.workerPayrollAndAttendance");
    },
    path: "/factory/payroll-hub?section=workers",
    icon: HardHat,
  },
  {
    get label() {
      return panelsText("panels.employees");
    },
    get description() {
      return panelsText("panels.employeeRecordsAndPayroll");
    },
    path: "/factory/payroll-hub?section=employees",
    icon: Users,
  },
  {
    get label() {
      return panelsText("panels.parties");
    },
    get description() {
      return panelsText("panels.factoryCustomersAndSuppliers");
    },
    path: "/factory/parties",
    icon: Users,
  },
  {
    get label() {
      return panelsText("panels.customers");
    },
    get description() {
      return panelsText("panels.factoryCustomerAccounts");
    },
    path: "/factory/parties?section=customers",
    icon: Users,
  },
  {
    get label() {
      return panelsText("panels.factorySuppliers");
    },
    get description() {
      return panelsText("panels.factorySupplierManagement");
    },
    path: "/factory/parties?section=suppliers",
    icon: Truck,
  },
  {
    get label() {
      return panelsText("panels.factoryVouchers");
    },
    get description() {
      return pageDescription("/factory/vouchers");
    },
    path: "/factory/vouchers",
    icon: FileText,
  },
  {
    get label() {
      return panelsText("panels.factoryAccounts");
    },
    get description() {
      return pageDescription("/factory/accounts");
    },
    path: "/factory/accounts",
    icon: PieChart,
  },
  {
    get label() {
      return panelsText("panels.supplierReport");
    },
    get description() {
      return panelsText("panels.supplierPerformanceReport");
    },
    path: "/factory/intelligence/supplier-hub?section=report",
    icon: FileText,
  },
  {
    get label() {
      return panelsText("panels.supplierStatement");
    },
    get description() {
      return panelsText("panels.supplierAccountStatement");
    },
    path: "/factory/intelligence/supplier-hub?section=statement",
    icon: FileText,
  },
  {
    get label() {
      return panelsText("panels.supplierScores");
    },
    get description() {
      return panelsText("panels.supplierScoringAndEvaluation");
    },
    path: "/factory/intelligence/supplier-hub?section=scores",
    icon: PieChart,
  },
  {
    get label() {
      return panelsText("panels.netPosition");
    },
    get description() {
      return panelsText("panels.assetsVsLiabilitiesNet");
    },
    path: "/factory/intelligence/financial-hub",
    icon: PieChart,
  },
  {
    get label() {
      return panelsText("panels.productionSummary");
    },
    get description() {
      return panelsText("panels.productionOutputSummary");
    },
    path: "/factory/intelligence/production-hub?section=production-summary",
    icon: BarChart3,
  },
  {
    get label() {
      return panelsText("panels.wasteTracking");
    },
    get description() {
      return panelsText("panels.productionWasteTracking");
    },
    path: "/factory/intelligence/production-hub?section=waste",
    icon: BarChart3,
  },
  {
    get label() {
      return panelsText("panels.mixOptimizer");
    },
    get description() {
      return panelsText("panels.rawMaterialMixOptimizer");
    },
    path: "/factory/intelligence/production-hub?section=mix-optimizer",
    icon: BarChart3,
  },
];

export const PROPERTIES_EXTRAS: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.propertiesDaybook");
    },
    get description() {
      return panelsText("panels.dailyTransactionLog");
    },
    path: "/properties/daybook",
    icon: Calendar,
  },
  {
    get label() {
      return panelsText("panels.propertiesAllDaybook");
    },
    get description() {
      return panelsText("panels.browseFilterAndView");
    },
    path: "/properties/transaction-journal",
    icon: Calendar,
  },
  {
    get label() {
      return panelsText("panels.propertiesAnalytics");
    },
    get description() {
      return panelsText("panels.propertiesAnalytics2");
    },
    path: "/properties/analytics",
    icon: PieChart,
  },
  {
    get label() {
      return panelsText("panels.rentalShops");
    },
    get description() {
      return panelsText("panels.shopsRentedOut");
    },
    path: "/properties/rentals?tab=shops",
    icon: Users,
  },
  {
    get label() {
      return panelsText("panels.rentalPayments");
    },
    get description() {
      return panelsText("panels.rentalsPaymentLog");
    },
    path: "/properties/rentals?tab=payments",
    icon: FileText,
  },
  {
    get label() {
      return panelsText("panels.mySettings");
    },
    get description() {
      return panelsText("panels.personalPreferences");
    },
    path: "/properties/my-settings",
    icon: Settings,
  },
];

export const PROPERTIES_DEVELOPER_EXTRAS: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.cashTransfer");
    },
    get description() {
      return panelsText("panels.transferFundsBetweenProperties");
    },
    path: "/properties/transfer",
    icon: ArrowLeftRight,
  },
];

export const PROPERTIES_ADMIN_EXTRAS: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.propertiesSettings");
    },
    get description() {
      return panelsText("panels.propertiesModuleConfiguration");
    },
    path: "/properties/settings",
    icon: Settings,
  },
];
