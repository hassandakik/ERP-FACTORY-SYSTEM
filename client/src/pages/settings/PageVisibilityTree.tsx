import type { ClientErrorLike } from "@/lib/clientError";
import { Fragment } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { Switch } from "@/components/ui/switch";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Info, ShieldCheck } from "lucide-react";
import { type FeatureKey } from "@shared/schema";
import type { SettingsRolePermissionRow } from "./settingsTypes";

const CONFIGURABLE_ROLES = ["Owner", "Manager"];

type PageNode = {
  label: string;
  featureKey: FeatureKey;
};

type PageGroup = {
  label: string;
  pages: PageNode[];
};

const ERP_GROUPS: PageGroup[] = [
  {
    label: "Overview",
    pages: [
      { label: "Dashboard / Tracking", featureKey: "dashboard" },
      { label: "Analytics", featureKey: "analytics" },
    ],
  },
  {
    label: "Sales & POS",
    pages: [
      { label: "Point of Sale", featureKey: "pos" },
      { label: "POS Daybook", featureKey: "pos_daybook" },
      { label: "Sales Report", featureKey: "sales_report" },
    ],
  },
  {
    label: "Inventory",
    pages: [
      { label: "Stock Items", featureKey: "stock_items" },
      { label: "Location Inventory", featureKey: "location_inventory" },
      { label: "Containers (OTW)", featureKey: "containers" },
      { label: "Stock OTW", featureKey: "stock_otw" },
      { label: "Stock Query", featureKey: "stock_query" },
      { label: "Location Summary", featureKey: "location_summary" },
      { label: "Optional Vouchers", featureKey: "optional_vouchers" },
    ],
  },
  {
    label: "Accounting",
    pages: [
      { label: "Accounts", featureKey: "accounts" },
      { label: "Suppliers", featureKey: "suppliers" },
      { label: "Customers", featureKey: "customers" },
      { label: "Vouchers", featureKey: "vouchers" },
      { label: "Create Voucher", featureKey: "create" },
      { label: "Daybook", featureKey: "daybook" },
      { label: "Payroll", featureKey: "payroll" },
    ],
  },
  {
    label: "System",
    pages: [{ label: "Settings", featureKey: "settings" }],
  },
];

function PageRow({
  page,
  permissionMap,
  onToggle,
  isPending,
}: {
  page: PageNode;
  permissionMap: Map<string, boolean>;
  onToggle: (role: string, featureKey: string, enabled: boolean) => void;
  isPending: boolean;
}) {
  const getPermission = (role: string): boolean => permissionMap.get(`${role}:${page.featureKey}`) ?? false;

  return (
    <tr className="border-b last:border-0 hover:bg-muted/20 transition-colors">
      <th scope="row" data-mobile-cell="title" className="px-4 py-3 text-start">
        <span className="break-words text-sm font-medium">{page.label}</span>
      </th>
      {CONFIGURABLE_ROLES.map((role) => (
        <td key={role} data-mobile-cell="field" className="px-3 py-3 text-center">
          <div className="flex min-h-11 items-center justify-center">
            <Switch
              aria-label={role + " visibility for " + page.label}
              checked={getPermission(role)}
              onCheckedChange={(enabled) => onToggle(role, page.featureKey, enabled)}
              disabled={isPending}
              data-testid={`switch-visibility-${role}-${page.featureKey}`}
            />
          </div>
        </td>
      ))}
    </tr>
  );
}

/**
 * ERP role-feature visibility remains managed here.
 *
 * Factory page/tab permissions are intentionally not mirrored into this role
 * tree. They are user-specific and are managed by Users & Permissions from the
 * shared Factory page/tab registries. Keeping a second Factory tree here was the
 * source of placeholder mappings, V2/V3 duplicates and permission drift.
 */
export function PageVisibilityTree({ appMode }: { appMode?: string }) {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();

  const {
    data: rolePermissions = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<SettingsRolePermissionRow[]>({
    queryKey: ["/api/settings/role-permissions", selectedCompany?.id],
    enabled: !!selectedCompany?.id && appMode !== "factory",
  });

  const permissionMap = new Map<string, boolean>();
  rolePermissions.forEach((permission) => {
    permissionMap.set(`${permission.role}:${permission.featureKey}`, permission.enabled);
  });

  const updatePermissionMutation = useMutation({
    mutationFn: async ({ role, featureKey, enabled }: { role: string; featureKey: string; enabled: boolean }) => {
      if (!selectedCompany?.id) throw new Error("No company selected");
      const res = await apiRequest("PUT", "/api/settings/role-permissions", {
        companyId: selectedCompany.id,
        permissions: [{ role, featureKey, enabled }],
      });
      return await res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/settings/role-permissions", selectedCompany?.id] });
    },
    onError: (error: ClientErrorLike) => {
      toast({
        title: "Update failed",
        description: error.message || "Failed to update permission",
        variant: "destructive",
      });
    },
  });

  if (!selectedCompany) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <Info className="h-8 w-8 mx-auto mb-3 opacity-50" />
        <p>Select a company to manage page visibility</p>
      </div>
    );
  }

  if (appMode === "factory") return <FactoryVisibilityNotice />;

  if (isLoading) {
    return <LoadingState title="Loading page visibility…" />;
  }

  if (isError)
    return (
      <ErrorState
        description="Page visibility could not be loaded."
        actionLabel="Try again"
        onAction={() => void refetch()}
      />
    );

  const handleToggle = (role: string, featureKey: string, enabled: boolean) => {
    updatePermissionMutation.mutate({ role, featureKey, enabled });
  };

  return (
    <div
      className="min-w-0 overflow-x-auto rounded-xl border"
      role="region"
      aria-label="ERP page visibility"
      tabIndex={0}
    >
      <MobileCardsTable className="w-full text-sm">
        <thead className="bg-muted/40">
          <tr className="border-b">
            <th scope="col" className="text-start py-2.5 px-4 font-medium text-muted-foreground">
              Page / Feature
            </th>
            {CONFIGURABLE_ROLES.map((role) => (
              <th
                key={role}
                scope="col"
                className="text-center py-2.5 px-3 font-medium text-muted-foreground min-w-[80px]"
              >
                {role}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ERP_GROUPS.map((group) => (
            <Fragment key={group.label}>
              <tr className="bg-muted/20">
                <td colSpan={CONFIGURABLE_ROLES.length + 1} className="px-4 py-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.label}
                  </span>
                </td>
              </tr>
              {group.pages.map((page) => (
                <PageRow
                  key={page.featureKey}
                  page={page}
                  permissionMap={permissionMap}
                  onToggle={handleToggle}
                  isPending={updatePermissionMutation.isPending}
                />
              ))}
            </Fragment>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

function FactoryVisibilityNotice() {
  const { t } = useApplicationLanguage();
  return (
    <div className="rounded-md border bg-muted/20 p-5" data-testid="factory-visibility-managed-per-user">
      <div className="flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 mt-0.5 text-muted-foreground shrink-0" />
        <div className="space-y-1">
          <p className="font-medium">{t("settings.userManagement")}</p>
          <p className="text-sm text-muted-foreground">{t("settings.selectUser")}</p>
        </div>
      </div>
    </div>
  );
}
