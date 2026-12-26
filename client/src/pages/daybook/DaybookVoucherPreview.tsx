import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { isGoldenCoastProgrammeVoucher, isVoucherMutationBlocked } from "@/lib/migratedVoucherGuard";
import { openDaybookVoucherEditor } from "./useDaybookIntercompany";
import { useDaybookVoucherDetails } from "./useDaybookVoucherDetails";
import { VoucherDetailsDialog } from "./VoucherDetailsDialog";
import type { BankAccount, DaybookPurchaseOrderData, DaybookUser, Employee, LedgerAccount, Voucher } from "./types";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export type DaybookVoucherTarget = { id: number; companyId: number };
type VoucherHeader = Voucher & { companyId: number };

export function daybookVoucherPreviewPath(target: DaybookVoucherTarget, companyType?: string | null) {
  const prefix =
    companyType === "properties"
      ? "/properties"
      : companyType === "factory" || companyType === "factory_v2"
        ? "/factory"
        : "";
  return `${prefix}/daybook?viewVoucherId=${target.id}&companyId=${target.companyId}`;
}

/** Used by All Daybook and company Daybook deep links. Always reads through
 * the normal active-company Daybook APIs, never through the journal's alternate
 * response shapes. A company change unmounts the stale preview. */
export function DaybookVoucherPreview({ target, onClose }: { target: DaybookVoucherTarget; onClose: () => void }) {
  // isLoading covers a company switch that is still syncing.
  const { selectedCompany, isLoading } = useCompany();
  if (isLoading || !selectedCompany || selectedCompany.id !== target.companyId || target.id <= 0) return null;
  return <ActiveVoucherPreview key={`${target.companyId}:${target.id}`} target={target} onClose={onClose} />;
}

function ActiveVoucherPreview({ target, onClose }: { target: DaybookVoucherTarget; onClose: () => void }) {
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const { formatAmount } = useCurrencyContext();
  const { formatDisplayDate, formatDisplayTime } = useDateFormat();
  const { data: me } = useQuery<DaybookUser>({ queryKey: [API.auth.me.path] });
  const role = me ? (selectedCompany?.role ?? me.currentRole ?? me.role) : undefined;
  const user = role ? { ...me, role } : undefined;
  const {
    data: header,
    isLoading,
    isError,
    refetch,
  } = useQuery<VoucherHeader>({
    queryKey: companyDataKey(`/api/vouchers/${target.id}`, target.companyId),
    ...frontendQueryPolicies.live,
  });
  const selectedVoucher = !isError && header?.companyId === target.companyId && header.id === target.id ? header : null;
  const { data: ledgerAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: companyDataKey(API.ledgerAccounts.list.path, target.companyId),
    enabled: !!selectedVoucher,
    ...frontendQueryPolicies.reference,
  });
  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({
    queryKey: companyDataKey(API.bankAccounts.list.path, target.companyId),
    enabled: !!selectedVoucher,
    ...frontendQueryPolicies.reference,
  });
  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: companyDataKey(API.employees.list.path, target.companyId),
    enabled: !!selectedVoucher,
    ...frontendQueryPolicies.reference,
  });
  const [viewOpen, setViewOpen] = useState(true);
  const [selectedDialogRow, setSelectedDialogRow] = useState<number | null>(null);
  const [viewProfitFilter, setViewProfitFilter] = useState<"all" | "gain" | "loss" | "even">("all");
  const [purchaseOrderData, setPurchaseOrderData] = useState<DaybookPurchaseOrderData | null>(null);
  const [poSupplierBalance, setPoSupplierBalance] = useState<string | null>(null);
  const [balanceRefreshKey, setBalanceRefreshKey] = useState(0);
  const details = useDaybookVoucherDetails({
    selectedVoucher,
    selectedCompany,
    viewDialogOpen: viewOpen,
    expandedVoucherId: null,
    purchaseOrderData,
    setPurchaseOrderData,
    setPoSupplierBalance,
    setSelectedDialogRow,
    balanceRefreshKey,
    setBalanceRefreshKey,
  });
  useEffect(() => {
    if (!viewOpen || (selectedVoucher?.voucherType !== "Sales" && selectedVoucher?.voucherType !== "POS")) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable]")) return;
      const filters: Partial<Record<string, typeof viewProfitFilter>> = { g: "gain", l: "loss", e: "even", a: "all" };
      const filter = filters[e.key.toLowerCase()];
      if (filter && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setViewProfitFilter(filter);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewOpen, selectedVoucher]);
  if (!selectedVoucher)
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <VoucherLoadNotice isLoading={isLoading} onRetry={() => void refetch()} />
      </Dialog>
    );

  const base =
    selectedCompany?.companyType === "properties"
      ? "/properties/vouchers"
      : selectedCompany?.companyType === "factory" || selectedCompany?.companyType === "factory_v2"
        ? "/factory/vouchers"
        : "/vouchers";
  return (
    <VoucherDetailsDialog
      {...details}
      open={viewOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onCloseForFxCorrection={() => setViewOpen(false)}
      onFxCorrectionClosed={onClose}
      selectedVoucher={selectedVoucher}
      revisionsErrorMessage={
        details.revisionsErrorDetail instanceof Error ? details.revisionsErrorDetail.message : undefined
      }
      retryVoucherRevisions={() => void details.retryVoucherRevisions()}
      formatAmount={formatAmount}
      formatDisplayDate={formatDisplayDate}
      formatDisplayTime={formatDisplayTime}
      purchaseOrderData={purchaseOrderData}
      poSupplierBalance={poSupplierBalance}
      selectedDialogRow={selectedDialogRow}
      setSelectedDialogRow={setSelectedDialogRow}
      viewProfitFilter={viewProfitFilter}
      setViewProfitFilter={setViewProfitFilter}
      user={user}
      employees={employees}
      ledgerAccounts={ledgerAccounts}
      bankAccounts={bankAccounts}
      canEdit={(v) =>
        !!role &&
        recordChanges.allowed &&
        !hasRolePermission(role, "pos.terminal") &&
        v.voucherType !== "Purchase" &&
        !isGoldenCoastProgrammeVoucher(v) &&
        !isVoucherMutationBlocked(v)
      }
      navigate={navigate}
      handleEdit={(v) => openDaybookVoucherEditor(v, { vouchersBase: base, navigate, toast })}
    />
  );
}

export function DaybookLinkedVoucherPreview() {
  const [path, navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const id = Number(params.get("viewVoucherId"));
  const companyId = Number(params.get("companyId"));
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(companyId) || companyId <= 0) return null;
  const onClose = () => {
    params.delete("viewVoucherId");
    params.delete("companyId");
    const query = params.toString();
    navigate(query ? `${path}?${query}` : path, { replace: true });
  };
  return <DaybookVoucherPreview target={{ id, companyId }} onClose={onClose} />;
}

function VoucherLoadNotice({ isLoading, onRetry }: { isLoading: boolean; onRetry: () => void }) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t("daybook.voucherDetails")}</DialogTitle>
        <DialogDescription>
          {isLoading ? t("daybook.loadingVoucherDetails") : t("daybook.couldNotLoadVoucher")}
        </DialogDescription>
      </DialogHeader>
      {!isLoading && <Button onClick={onRetry}>{t("daybook.retry")}</Button>}
    </DialogContent>
  );
}
