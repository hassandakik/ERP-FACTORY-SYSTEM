import { PageHeaderActions } from "@/components/PageHeaderActions";
import { PageHeadingContext } from "@/components/pageHeaderLevel";
import { VisitContext } from "@/lib/workspace-visit";
import { Children, useContext, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowLeft, ChevronUp, ChevronDown } from "lucide-react";
import { useCursorNav } from "@/contexts/CursorNavContext";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { getParentRoute } from "@/lib/parent-routes";
import { canGoBackToPreviousErpLocation } from "@/lib/erp-navigation-history";
import { useLocation } from "wouter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

export interface PageHeaderProps {
  title: React.ReactNode;
  /**
   * Explanatory copy. Hidden on ERP phones to keep the task title and actions in
   * view; use `meta` for contextual information that must stay visible.
   */
  subtitle?: React.ReactNode;
  /**
   * Contextual line (record name, period, company, status badges) that stays
   * visible at every width, unlike the explanatory `subtitle`.
   */
  meta?: React.ReactNode;
  /** Optional icon rendered inline next to the title. */
  icon?: React.ReactNode;
  showBackButton?: boolean;
  /** Optional deterministic Back target. When omitted, the parent-route registry is used. */
  backTarget?: string | null;
  /**
   * Page-specific Back behaviour (for example returning to a tab with its query
   * state). Used when rendered outside the tracked workspace.
   */
  onBack?: () => void;
  /** Stable test id for the Back control; legacy pages keep their historical ids. */
  backButtonTestId?: string;
  /** @deprecated — Dashboard button has been removed globally. This prop is kept for backward compatibility but has no effect. */
  showHomeButton?: boolean;
  showCursorNavButtons?: boolean;
  children?: React.ReactNode;
}

function isManualPageBackControl(element: HTMLElement): boolean {
  const testId = element.getAttribute("data-testid")?.toLowerCase() || "";
  if (testId.includes("button-back") || testId.startsWith("back-") || testId.endsWith("-back")) return true;

  const label = (element.getAttribute("aria-label") || element.getAttribute("title") || element.textContent || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  return /^back(?:\s+to\b|\s*$)/.test(label);
}

function useHeaderBack(location: string, backTarget: PageHeaderProps["backTarget"], onBack: PageHeaderProps["onBack"]) {
  const resolvedBackTarget = backTarget === undefined ? getParentRoute(location) : backTarget;
  const visit = useContext(VisitContext);
  const hasTrackedBack = canGoBackToPreviousErpLocation();
  const handleSharedBack = useBackToParent(resolvedBackTarget);
  const handleBack = visit ? handleSharedBack : (onBack ?? handleSharedBack);

  const available = hasTrackedBack || (!visit && Boolean(onBack || resolvedBackTarget));
  return { handleBack, available };
}

export function PageHeader({
  title,
  subtitle,
  meta,
  icon,
  showBackButton = true,
  backTarget,
  onBack,
  backButtonTestId = "button-back",
  showCursorNavButtons = true,
  children,
}: PageHeaderProps) {
  const { t } = useModuleTranslation(shellCatalog);
  const { config } = useCursorNav();
  const [location] = useLocation();
  const headerRef = useRef<HTMLElement>(null);
  const [hasNearbyManualBack, setHasNearbyManualBack] = useState(false);
  const { handleBack, available } = useHeaderBack(location, backTarget, onBack);
  // Inside a hub the hub owns the main heading, so a tab's own header is drawn as a lighter section title.
  const isSection = useContext(PageHeadingContext) === "h2";

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    // Some legacy pages still own a page-level Back control while they are being
    // migrated to PageHeader. Suppress the shared control whenever one exists in
    // the same page container. Using the nearest page/main container avoids
    // unrelated Back controls rendered in dialogs, portals, tables, or sidebars.
    const scope =
      header.closest<HTMLElement>("[data-page-back-scope], main, [role='main'], .container") ??
      header.parentElement ??
      header;

    const detectManualBack = () => {
      const hasManualBack = Array.from(scope.querySelectorAll<HTMLElement>("button, a")).some((element) => {
        if (header.contains(element)) return false;
        return isManualPageBackControl(element);
      });
      setHasNearbyManualBack(hasManualBack);
    };

    detectManualBack();
    const observer = new MutationObserver(detectManualBack);
    observer.observe(scope, {
      attributes: true,
      attributeFilter: ["aria-label", "title", "data-testid"],
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [location]);

  const hasBack = showBackButton && !hasNearbyManualBack && available;
  const hasCursorNav = showCursorNavButtons && !!config;
  const hasNav = hasBack || hasCursorNav;
  // Permission-gated actions render `false`/`null`; only reserve the action row
  // when at least one action is actually visible.
  const hasActions = Children.toArray(children).length > 0;

  // Phone header contract, shared by ERP, Factory, Properties and POS. One grid serves every width:
  //  - phones: a lone Back control sits inline before the title (no separate
  //    navigation row) and actions wrap into shared, evenly filled rows below;
  //  - sm and up: navigation keeps its own row above a title/actions row whose
  //    actions align to the end, matching the established desktop header. The
  //    actions column shrinks to what the title leaves (12rem, or half a narrow header) and its
  //    buttons wrap, so a tablet content area beside the sidebar never clips them.
  const { inlineNav, titleRow, placement } = headerLayout(hasNav, hasCursorNav);
  return (
    <header
      ref={headerRef}
      className={cn(
        "grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-1 gap-y-2 sm:grid-cols-[minmax(min(12rem,50%),1fr)_minmax(0,max-content)] sm:gap-x-4 sm:gap-y-3",
        isSection ? "mb-3" : "mb-3 border-b border-border pb-3 sm:mb-5 sm:pb-4"
      )}
      data-testid="page-header"
      data-erp-mobile-header="true"
    >
      {hasNav && (
        <nav
          className={cn(
            "-ms-2 flex items-center gap-1 sm:col-span-2 sm:col-start-1 sm:row-start-1 sm:flex-wrap",
            inlineNav ? "col-start-1 row-start-1" : "col-span-2 row-start-1 flex-wrap"
          )}
          aria-label={t("shell.pageNavigation")}
        >
          <PageHeaderNav
            showBack={hasBack}
            onBack={handleBack}
            backButtonTestId={backButtonTestId}
            showCursor={showCursorNavButtons}
          />
        </nav>
      )}
      <div
        className={cn(
          "min-w-0 self-center sm:col-span-1 sm:col-start-1 sm:self-end",
          !isSection && "border-s-[3px] border-primary ps-3",
          titleRow,
          placement
        )}
      >
        <PageTitle title={title} subtitle={subtitle} meta={meta} icon={icon} />
      </div>
      {hasActions && (
        <div
          role="group"
          aria-label={t("shell.pageActions")}
          className={cn(
            "col-span-2 flex min-w-0 flex-wrap items-center gap-2 sm:col-span-1 sm:col-start-2 sm:justify-end sm:self-end",
            titleRow,
            // Phone: fill each wrapped row evenly; each action keeps its full label.
            "*:min-w-0 *:flex-auto sm:*:flex-none",
            "[&>button]:justify-center *:data-slot:justify-center"
          )}
          data-testid="page-header-actions"
        >
          <PageHeaderActions actions={Children.toArray(children)} />
        </div>
      )}
    </header>
  );
}

/** The shared Back control and the previous/next record arrows. */
function PageHeaderNav({
  showBack,
  onBack,
  backButtonTestId,
  showCursor,
}: {
  showBack: boolean;
  onBack: () => void;
  backButtonTestId: string;
  showCursor: boolean;
}) {
  const { config } = useCursorNav();
  const cursor = showCursor ? config : null;
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <>
      {showBack && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="gap-1 text-muted-foreground hover:text-foreground"
          data-testid={backButtonTestId}
          data-page-back-owner="shared"
          aria-label={t("shell.back")}
        >
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
          <span className="hidden sm:inline">{t("shell.back")}</span>
        </Button>
      )}

      {cursor && (
        <>
          <Button
            variant="ghost"
            size="icon"
            onClick={cursor.onUp}
            disabled={!cursor.canNavigateUp}
            aria-label={t("shell.previousRecord")}
            data-testid="button-cursor-up"
          >
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={cursor.onDown}
            disabled={!cursor.canNavigateDown}
            aria-label={t("shell.nextRecord")}
            data-testid="button-cursor-down"
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </Button>
        </>
      )}
    </>
  );
}

function PageTitle({ title, subtitle, meta, icon }: Pick<PageHeaderProps, "title" | "subtitle" | "meta" | "icon">) {
  const Heading = useContext(PageHeadingContext);
  return (
    <>
      <Heading
        className={cn(
          "flex min-w-0 items-center gap-2 tracking-tight",
          Heading === "h1" ? "text-lg font-bold sm:text-2xl" : "text-base font-semibold sm:text-lg"
        )}
        data-testid="text-page-title"
      >
        {icon && <span className="inline-flex shrink-0 text-muted-foreground">{icon}</span>}
        <span className="min-w-0 wrap-break-word">{title}</span>
      </Heading>
      {/* Phones hide explanatory copy in every shell; `meta` carries anything that must stay visible. */}
      {subtitle && (
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground hidden sm:block" data-testid="text-page-subtitle">
          {subtitle}
        </p>
      )}
      {meta && <PageMetaSection meta={meta} />}
    </>
  );
}

function PageMetaSection({ meta }: { meta: PageHeaderProps["meta"] }) {
  return (
    <div
      className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground sm:text-sm"
      data-testid="text-page-meta"
    >
      {meta}
    </div>
  );
}

function headerLayout(hasNav: boolean, hasCursorNav: boolean) {
  const inlineNav = hasNav && !hasCursorNav;
  const titleRow = hasNav ? "sm:row-start-2" : "sm:row-start-1";
  const placement = inlineNav
    ? "col-start-2 row-start-1"
    : hasNav
      ? "col-span-2 row-start-2"
      : "col-span-2 row-start-1";
  return { inlineNav, titleRow, placement };
}
