import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Building2, FileText, Package, Plus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { SupplierWithBalance } from "./factorySupplierTypes";
import { DirectContainer } from "./AssignContainersDialog";
import { BrokerOverviewPanelSection1, usdText } from "./BrokerOverviewPanelSection1";
import { BrokerOverviewPanelSection2 } from "./BrokerOverviewPanelSection2";

interface BrokerOverviewLedgerSection {
  currencyCode: string;
  netBalance?: string | null;
  isBrokerPool?: boolean | null;
}

interface BrokerOverviewStatement {
  currencyLedgers?: BrokerOverviewLedgerSection[];
}

interface BrokerOverviewPanelProps {
  parentViewSupplierId: number;
  allSuppliers: SupplierWithBalance[];
  subAccountsByParent: Record<number, SupplierWithBalance[]>;
  brokerOverviewStatement: unknown;
  brokerOverviewLoading: boolean;
  brokerIncludeOtw: boolean;
  setBrokerIncludeOtw: (val: boolean) => void;
  setParentViewSupplierId: (id: number | null) => void;
  openChildStatement: (id: number) => void;
  openPaymentDialog: (sup: SupplierWithBalance) => void;
  openFxConversionDialog: (sup: SupplierWithBalance, currencyCode: string, balance: number) => void;
  formatNum: (val: string) => string;
  formatDate: (val: string) => string;
  /** Direct containers held by the broker itself (not yet moved to a linked supplier) */
  directContainers: DirectContainer[];
  directContainersLoading: boolean;
  /** Open the "Add Linked Supplier" form pre-filled with this broker as parent */
  onAddLinkedSupplier: () => void;
  /** Open the "Assign Containers" dialog targeting a specific linked supplier */
  onAssignContainersTo: (supplierId: number, supplierName: string) => void;
  onManageSupplierLink: (supplier: SupplierWithBalance) => void;
  /** Read-only company roles get none of these actions (all default to true). */
  canAddLinkedSupplier?: boolean;
  canChangeExistingRecords?: boolean;
  canRecordFxTransfer?: boolean;
  canRecordPayment?: boolean;
}

export function BrokerOverviewPanel({
  parentViewSupplierId,
  allSuppliers,
  subAccountsByParent,
  brokerOverviewStatement,
  brokerOverviewLoading,
  brokerIncludeOtw,
  setBrokerIncludeOtw,
  setParentViewSupplierId,
  openChildStatement,
  openPaymentDialog,
  openFxConversionDialog,
  formatNum,
  formatDate,
  directContainers,
  directContainersLoading,
  onAddLinkedSupplier,
  onAssignContainersTo,
  onManageSupplierLink,
  canAddLinkedSupplier = true,
  canChangeExistingRecords = true,
  canRecordFxTransfer = true,
  canRecordPayment = true,
}: BrokerOverviewPanelProps) {
  const parentSup = allSuppliers.find((s) => s.id === parentViewSupplierId);
  const children = subAccountsByParent[parentViewSupplierId] || [];

  // Pool balances from broker activity ledger (all currencies, net balance per currency section)
  const brokerStatement = brokerOverviewStatement as BrokerOverviewStatement | undefined;
  const brokerOwnBalances: { currencyCode: string; balance: number; isBrokerPool: boolean }[] = (
    brokerStatement?.currencyLedgers || []
  )
    .map((section) => ({
      currencyCode: section.currencyCode,
      balance: parseFloat(section.netBalance || "0"),
      isBrokerPool: !!section.isBrokerPool,
    }))
    .filter((b: { balance: number }) => Math.abs(b.balance) > 0.001);

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <PageHeader
        title={<span data-testid="text-parent-supplier-name">{parentSup?.name || "Loading..."}</span>}
        onBack={() => setParentViewSupplierId(null)}
        backButtonTestId="button-back-from-parent-view"
        meta={
          <>
            <Badge variant="secondary" className="text-xs">
              <Building2 className="h-3 w-3 mr-1" />
              Broker
            </Badge>
            <span>
              {children.length} linked supplier{children.length !== 1 ? "s" : ""}
              {directContainers.length > 0 && (
                <span className="ml-2 text-amber-500">
                  · {directContainers.length} direct container{directContainers.length !== 1 ? "s" : ""}
                </span>
              )}
            </span>
          </>
        }
      >
        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          data-testid="label-broker-overview-include-otw"
        >
          <Switch
            checked={brokerIncludeOtw}
            onCheckedChange={setBrokerIncludeOtw}
            data-testid="switch-broker-overview-include-otw"
          />
          <span className="text-xs font-normal text-muted-foreground">Include OTW containers</span>
        </label>

        {canAddLinkedSupplier && (
          <Button variant="outline" size="sm" onClick={onAddLinkedSupplier} data-testid="button-add-linked-supplier">
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Add Linked Supplier
          </Button>
        )}

        {parentSup && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => openChildStatement(parentSup.id)}
            data-testid="button-parent-own-statement"
          >
            <FileText className="h-3.5 w-3.5 mr-1.5" />
            Broker Statement
          </Button>
        )}
      </PageHeader>

      {/* ── Broker KPIs ───────────────────────────────────────────── */}
      {parentSup && (
        <BrokerOverviewPanelSection1
          parentSup={parentSup}
          children={children}
          directContainersLoading={directContainersLoading}
          directContainers={directContainers}
          brokerOverviewLoading={brokerOverviewLoading}
          brokerOwnBalances={brokerOwnBalances}
          formatNum={formatNum}
        />
      )}

      {/* ── Direct Containers (broker-owned, not yet under a linked supplier) ── */}
      {(directContainersLoading || directContainers.length > 0) && (
        <div className="rounded-xl border overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-amber-50/60 dark:bg-amber-950/20">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <span className="text-sm font-semibold">
                Direct Containers
                {!directContainersLoading && (
                  <span className="ml-1.5 text-muted-foreground font-normal text-xs">
                    ({directContainers.length}) — held directly under broker, not yet assigned to a linked supplier
                  </span>
                )}
              </span>
            </div>
            {children.length > 0 && directContainers.length > 0 && (
              <span className="text-xs text-muted-foreground italic">
                Use "Assign Containers" on a linked supplier to move them
              </span>
            )}
          </div>

          {directContainersLoading ? (
            <div className="p-4 space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 rounded-sm bg-muted animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="divide-y">
              {directContainers.map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="font-mono font-semibold text-sm">{c.containerNumber}</span>
                  <StatusBadge status={c.status} label={c.status} showIcon={false} className="text-[11px]" />
                  <span className="text-xs text-muted-foreground">{c.currencyCode}</span>
                  {c.totalKg && (
                    <span className="text-xs text-muted-foreground">
                      {parseFloat(c.totalKg).toLocaleString("en-US", { maximumFractionDigits: 0 })} kg
                    </span>
                  )}
                  {c.finalPayableAmount && (
                    <span className="text-xs font-medium">
                      {c.currencyCode === "USD"
                        ? usdText(parseFloat(c.finalPayableAmount))
                        : `${c.currencyCode} ${parseFloat(c.finalPayableAmount).toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`}
                    </span>
                  )}
                  {c.arrivalDate && <span className="text-xs text-muted-foreground ml-auto">{c.arrivalDate}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Linked Suppliers list ────────────────────────────────────────── */}
      <BrokerOverviewPanelSection2
        children={children}
        canAddLinkedSupplier={canAddLinkedSupplier}
        onAddLinkedSupplier={onAddLinkedSupplier}
        openChildStatement={openChildStatement}
        formatDate={formatDate}
        canChangeExistingRecords={canChangeExistingRecords}
        directContainers={directContainers}
        onAssignContainersTo={onAssignContainersTo}
        onManageSupplierLink={onManageSupplierLink}
        canRecordFxTransfer={canRecordFxTransfer}
        openFxConversionDialog={openFxConversionDialog}
        canRecordPayment={canRecordPayment}
        openPaymentDialog={openPaymentDialog}
      />
    </div>
  );
}
