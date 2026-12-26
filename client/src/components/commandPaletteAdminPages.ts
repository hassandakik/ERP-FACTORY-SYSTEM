import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Bot,
  Link as LinkIcon,
  PieChart,
  Settings,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import type { PageEntry } from "./CommandPaletteDESCRIPTIONS";
import { panelsText } from "@/i18n/catalog/panels";

/** Administration pages of the command palette, shown to people who may manage them. */
export const adminPages: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.settings");
    },
    get description() {
      return panelsText("panels.appConfigurationAndSystem");
    },
    path: "/settings",
    icon: Settings,
  },
  {
    get label() {
      return panelsText("panels.chatbotSettings");
    },
    get description() {
      return panelsText("panels.aiAssistantConfiguration");
    },
    path: "/chatbot-settings",
    icon: Bot,
  },
  {
    get label() {
      return panelsText("panels.notificationSettings");
    },
    get description() {
      return panelsText("panels.configureNotificationRecipient");
    },
    path: "/notification-settings",
    icon: Bell,
  },
  {
    get label() {
      return panelsText("panels.deletedItems");
    },
    get description() {
      return panelsText("panels.viewAndRestoreDeleted");
    },
    path: "/deleted-items",
    icon: Trash2,
  },
  {
    get label() {
      return panelsText("panels.orphanedRecords");
    },
    get description() {
      return panelsText("panels.recordsWithMissingReferences");
    },
    path: "/orphaned-records",
    icon: LinkIcon,
  },
  {
    get label() {
      return panelsText("panels.inventoryRepair");
    },
    get description() {
      return panelsText("panels.fixInventoryDiscrepancies");
    },
    path: "/inventory-repair",
    icon: Wrench,
  },
  {
    get label() {
      return panelsText("panels.convergenceReconciliation");
    },
    get description() {
      return panelsText("panels.checkDocumentsAgainstThe");
    },
    path: "/convergence-reconciliation",
    icon: ShieldCheck,
    erpShellOnly: true,
  },
  {
    get label() {
      return panelsText("panels.balanceRepair");
    },
    get description() {
      return panelsText("panels.fixRentLedgerDrift");
    },
    path: "/balance-repair",
    icon: Wrench,
  },
  {
    get label() {
      return panelsText("panels.netPositionDetails");
    },
    get description() {
      return panelsText("panels.detailedNetPositionBreakdown");
    },
    path: "/net-position-details",
    icon: PieChart,
  },
  {
    get label() {
      return panelsText("panels.importCycleDiagnostics");
    },
    get description() {
      return panelsText("panels.diagnoseImportCycleIssues");
    },
    path: "/import-cycle-diagnostics",
    icon: AlertTriangle,
  },
  {
    get label() {
      return panelsText("panels.accountMigration");
    },
    get description() {
      return panelsText("panels.moveALedgerAccount");
    },
    path: "/account-migration",
    icon: ArrowRight,
  },
  {
    get label() {
      return panelsText("panels.intercompanyLinks");
    },
    get description() {
      return panelsText("panels.configureCrossCompanyPayment");
    },
    path: "/intercompany-links",
    icon: ArrowRight,
  },
];

// These are registered in the Factory shell; ERP-only admin paths otherwise
// redirect to the Factory default page before their component can render.
export const factoryAdminPages: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.factorySettings");
    },
    get description() {
      return panelsText("panels.factoryConfiguration");
    },
    path: "/factory/settings",
    icon: Settings,
  },
  {
    get label() {
      return panelsText("panels.factoryChatbotSettings");
    },
    get description() {
      return panelsText("panels.factoryChatbotConfiguration");
    },
    path: "/factory/chatbot-settings",
    icon: Bot,
  },
  {
    get label() {
      return panelsText("panels.deletedItems");
    },
    get description() {
      return panelsText("panels.restoreOrReviewDeleted");
    },
    path: "/factory/deleted-items",
    icon: Trash2,
  },
  {
    get label() {
      return panelsText("panels.orphanedRecords");
    },
    get description() {
      return panelsText("panels.factoryRecordsMissingReference");
    },
    path: "/factory/orphaned-records",
    icon: LinkIcon,
  },
  {
    get label() {
      return panelsText("panels.inventoryRepair");
    },
    get description() {
      return panelsText("panels.investigateFactoryInventoryDis");
    },
    path: "/factory/inventory-repair",
    icon: Wrench,
  },
  {
    get label() {
      return panelsText("panels.importCycleDiagnostics");
    },
    get description() {
      return panelsText("panels.inspectFactoryImportIssues");
    },
    path: "/factory/import-cycle-diagnostics",
    icon: AlertTriangle,
  },
  {
    get label() {
      return panelsText("panels.accountGroups");
    },
    get description() {
      return panelsText("panels.factoryAccountGroupSettings");
    },
    path: "/factory/account-groups",
    icon: PieChart,
  },
  {
    get label() {
      return panelsText("panels.companyDataReset");
    },
    get description() {
      return panelsText("panels.restrictedFactoryMaintenance");
    },
    path: "/factory/company-data-reset",
    icon: Wrench,
  },
];
