import { useState } from "react";
import { Redirect, useLocation } from "wouter";
import { PageHeader } from "@/components/PageHeader";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MapPin, BookOpen, Users, Truck, FolderTree, Package } from "lucide-react";

import type { EntityType, SidebarGroup } from "./types";
import { entityConfig } from "./utils";
import { EntityFormWrapper } from "./components/EntityFormWrapper";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { isCreateOnlyVerifiedSignature } from "@shared/createOnlyRolePolicy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingcreateCatalog } from "@/i18n/catalog/accountingcreate";

/** Entity forms whose endpoint is a handler-verified Create Only create. */
function isCreateOnlyEntity(entity: EntityType): boolean {
  return isCreateOnlyVerifiedSignature("POST", entityConfig[entity].endpoint);
}

/**
 * Factory and Properties create their master data here. ERP creates each record on the page that
 * lists it, so an old ERP link opens Accounts instead.
 */
export default function AccountingCreate() {
  const [location] = useLocation();
  return location === "/create" ? <Redirect replace to="/accounts" /> : <MasterDataCreatePage />;
}

function MasterDataCreatePage() {
  const { t } = useModuleTranslation(accountingcreateCatalog);
  // Create Only may open only the forms the server accepts (supplier, stock
  // item); every other master-data create stays hidden for that role.
  const { isCreateOnly } = useExistingRecordChangeAccess();
  const [chosenEntity, setSelectedEntity] = useState<EntityType>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("entity") === "supplier"
      ? "supplier"
      : "location"
  );
  const selectedEntity: EntityType = isCreateOnly && !isCreateOnlyEntity(chosenEntity) ? "supplier" : chosenEntity;
  const config = entityConfig[selectedEntity];

  const allSidebarGroups: SidebarGroup[] = [
    {
      label: t("accountingcreate.accounts"),
      items: [
        { key: "location", label: t("accountingcreate.location2"), icon: MapPin },
        { key: "ledger", label: t("accountingcreate.ledger"), icon: BookOpen },
        { key: "employee", label: t("accountingcreate.employee"), icon: Users },
        { key: "supplier", label: t("accountingcreate.supplier"), icon: Truck },
      ],
    },
    {
      label: t("accountingcreate.inventory"),
      items: [
        { key: "stockGroup", label: t("accountingcreate.stockGroup"), icon: FolderTree },
        { key: "stockItem", label: t("accountingcreate.stockItem"), icon: Package },
      ],
    },
  ];
  const sidebarGroups: SidebarGroup[] = isCreateOnly
    ? allSidebarGroups
        .map((group) => ({ ...group, items: group.items.filter((item) => isCreateOnlyEntity(item.key)) }))
        .filter((group) => group.items.length > 0)
    : allSidebarGroups;

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 pb-10">
      <PageHeader title={t("accountingcreate.createMasterData")} />
      <p className="text-sm text-muted-foreground">{t("accountingcreate.setUpAccountsPeople")}</p>
      {isCreateOnly && (
        <p role="status" data-testid="create-only-master-data-note" className="text-xs text-muted-foreground">
          {t("accountingcreate.createOnlyUsersAdd")}
        </p>
      )}

      {/* Mobile entity selector */}
      <div className="md:hidden">
        <Select value={selectedEntity} onValueChange={(v) => setSelectedEntity(v as EntityType)}>
          <SelectTrigger className="w-full" data-testid="select-entity-mobile">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sidebarGroups.map((group) => (
              <SelectGroup key={group.label}>
                <SelectLabel>{group.label}</SelectLabel>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <SelectItem key={item.key} value={item.key}>
                      <span className="flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <nav
          className="hidden md:block w-56 shrink-0 space-y-6 rounded-2xl border border-border/70 bg-card/70 p-3"
          aria-label={t("accountingcreate.masterDataTypes")}
        >
          {sidebarGroups.map((group) => (
            <div key={group.label}>
              <h3 className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                {group.label}
              </h3>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = selectedEntity === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => setSelectedEntity(item.key)}
                      data-testid={`tab-${item.key === "stockGroup" ? "stock-group" : item.key === "stockItem" ? "stock-item" : item.key}`}
                      className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2.5 text-start text-sm transition-colors ${
                        isActive
                          ? "border-primary/30 bg-primary/10 font-semibold text-primary shadow-sm"
                          : "border-transparent text-muted-foreground hover:border-border/70 hover:bg-muted/60 hover:text-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="flex-1 min-w-0">
          <EntityFormWrapper key={selectedEntity} entityType={selectedEntity} config={config} />
        </div>
      </div>
    </div>
  );
}
