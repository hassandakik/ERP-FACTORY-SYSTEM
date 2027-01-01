/**
 * The shared Daybook frame: the ERP Daybook's header, KPI strip, tab strip,
 * results bar, table shell and loading / error / empty states, rendered by the
 * ERP (and Properties), Factory and POS Daybooks alike.
 *
 * Presentation only. Each Daybook keeps its own data source, columns, row
 * renderer, permissions and exports; the frame receives values and handlers.
 */
import { ErrorText } from "@/components/error-help/ErrorText";
import type { ReactNode } from "react";
import { ClipboardList, EyeOff, History, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { BLUE_HEAD_CLASS, QUIET_HEADER_CLASS } from "@/components/pageLook";
import { ReportExportMenu, type ReportExportOption } from "@/components/export/ReportExportMenu";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AuditLog } from "@/pages/settings/AuditLog";
import { cn } from "@/lib/utils";
import type { DaybookTab } from "./useDaybookTab";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog, daybookText } from "@/i18n/catalog/daybook";

export function DaybookPage({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-4 md:gap-5", className)} {...props}>
      {children}
    </div>
  );
}

export interface DaybookHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  showBackButton?: boolean;
  /** Export menu items; the menu is left out when there are none. */
  exportOptions?: readonly ReportExportOption[];
  exportBusy?: boolean;
  exportDisabled?: boolean;
  /** Further header actions (for example New Voucher), after the export menu. */
  children?: ReactNode;
}

export function DaybookHeader({
  title,
  subtitle,
  meta,
  showBackButton = true,
  exportOptions,
  exportBusy = false,
  exportDisabled = false,
  children,
}: DaybookHeaderProps) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <section className={QUIET_HEADER_CLASS} aria-label={t("daybook.daybookHeading")}>
      <PageHeader title={title} subtitle={subtitle} meta={meta} showBackButton={showBackButton}>
        {exportOptions && exportOptions.length > 0 && (
          <ReportExportMenu
            className="gap-2"
            busy={exportBusy}
            disabled={exportDisabled}
            options={exportOptions}
            data-testid="button-daybook-export"
          />
        )}
        {children}
      </PageHeader>
    </section>
  );
}

const TAB_META: Record<DaybookTab, { label: string; icon: LucideIcon }> = {
  transactions: {
    get label() {
      return daybookText("daybook.transactions2");
    },
    icon: ClipboardList,
  },
  activity: {
    get label() {
      return daybookText("daybook.editsActivity");
    },
    icon: History,
  },
};

/**
 * Transactions / Edits & Activity. The open tab lives in `?tab=` (see
 * useDaybookTab); `children` holds the Transactions panel, the activity panel
 * is the shared audit log.
 */
export function DaybookTabs({
  value,
  onValueChange,
  tabs,
  label = daybookText("daybook.daybookSections"),
  children,
}: {
  value: DaybookTab;
  onValueChange: (value: DaybookTab) => void;
  tabs: readonly DaybookTab[];
  label?: string;
  children: ReactNode;
}) {
  // Subscribes so the default texts above follow the language.
  useModuleTranslation(daybookCatalog);
  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as DaybookTab)}>
      <TabsList aria-label={label}>
        {tabs.map((tab) => {
          const { label: tabLabel, icon: Icon } = TAB_META[tab];
          return (
            <TabsTrigger key={tab} value={tab} data-testid={`tab-daybook-${tab}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tabLabel}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {tabs.includes("transactions") && (
        <TabsContent value="transactions" className="mt-4 space-y-4">
          {children}
        </TabsContent>
      )}
      {tabs.includes("activity") && (
        <TabsContent value="activity" className="mt-2">
          <Card className="rounded-2xl p-3 sm:p-4">
            {value === "activity" && <AuditLog context="daybook" defaultActions="all" />}
          </Card>
        </TabsContent>
      )}
    </Tabs>
  );
}

/** The one box holding a Daybook's filters (`DaybookFilterBar`) and its transactions (`DaybookResults`). */
export function DaybookLedger({ children }: { children: ReactNode }) {
  return <Card className="overflow-hidden rounded-2xl">{children}</Card>;
}

/** Edge-to-edge table in the box, under the solid blue heading row. */
const RESULTS_TABLE_CLASS = cn(
  "border-t [&_[data-table-scroll-region]]:rounded-none [&_[data-table-scroll-region]]:border-0",
  BLUE_HEAD_CLASS
);

/** "Transactions" title row, its right-hand tools and the table. Goes inside a `DaybookLedger`. */
export function DaybookResults({
  title = daybookText("daybook.transactions2"),
  description,
  count,
  tools,
  footer,
  children,
}: {
  title?: string;
  description?: ReactNode;
  count?: ReactNode;
  tools?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  // Subscribes so the default texts above follow the language.
  useModuleTranslation(daybookCatalog);
  return (
    <section aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            {title}
            {count !== undefined && count !== null && (
              <span className="text-sm font-normal text-muted-foreground tabular-nums" data-testid="daybook-count">
                ({count})
              </span>
            )}
          </h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {tools ? <div className="flex flex-wrap items-center gap-2">{tools}</div> : null}
      </div>
      <div className={RESULTS_TABLE_CLASS}>{children}</div>
      {footer ? <div className="border-t px-3 pb-3">{footer}</div> : null}
    </section>
  );
}

export function DaybookShowHiddenButton({
  showHidden,
  onToggle,
  hiddenCount,
}: {
  showHidden: boolean;
  onToggle: () => void;
  hiddenCount: number;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onToggle}
      disabled={hiddenCount === 0}
      className={cn("gap-1.5", showHidden && "text-foreground")}
      data-testid="button-show-hidden"
    >
      <EyeOff className="w-4 h-4" />
      {showHidden ? t("daybook.showingHidden") : t("daybook.showHidden")}
    </Button>
  );
}

/**
 * Loading, failure and empty are three different situations; a failed request
 * must never look like a day with no transactions. Returns null when there are
 * rows to show.
 */
export function DaybookTableState({
  isLoading,
  errorMessage,
  onRetry,
  isEmpty,
  emptyTitle = daybookText("daybook.noTransactionsFoundFor"),
  emptyDescription,
  emptyAction,
}: {
  isLoading: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  isEmpty: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
}): React.JSX.Element | null {
  const { t } = useModuleTranslation(daybookCatalog);
  if (errorMessage) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center" role="alert" data-testid="daybook-error">
        <ErrorText className="text-sm text-destructive">{errorMessage}</ErrorText>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} data-testid="button-daybook-retry">
            {t("daybook.tryAgain")}
          </Button>
        )}
      </div>
    );
  }
  if (isLoading) {
    return (
      <div
        className="space-y-2 p-4"
        role="status"
        aria-label={t("daybook.loadingTransactions")}
        data-testid="daybook-loading"
      >
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-8 w-full" />
        ))}
      </div>
    );
  }
  if (isEmpty) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
        className="rounded-none border-0"
        data-testid="daybook-empty"
      />
    );
  }
  return null;
}
