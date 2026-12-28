import { useRef } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLoadOnApproach } from "@/hooks/use-load-on-approach";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

/** Progress of the step being fetched; lists that already hold every row leave it out. */
export interface LoadMoreState {
  isPending: boolean;
  isError: boolean;
  retry: () => void;
}

interface PaginationBarBaseProps {
  /** How many steps are on screen, counting from 1. */
  page: number;
  /** Asked for the next step as the end of the list nears, or when the reader presses the button. */
  onPageChange: (page: number) => void;
  loadMore?: LoadMoreState;
  noun?: string;
  ariaLabel?: string;
  "data-testid"?: string;
}

/** What a server-paged list hands to its bar in one go (from `useLoadedPages`). */
export type ListPager = Pick<PaginationBarBaseProps, "page" | "onPageChange" | "loadMore">;

export type PaginationBarProps = PaginationBarBaseProps &
  (
    | { pageSize: number; total: number; totalPages: number; loadedCount?: never; hasMore?: never }
    | { pageSize?: never; total?: never; totalPages?: never; loadedCount: number; hasMore: boolean }
  );

/** Rows on screen, and whether more can be brought in. */
function listProgress(props: PaginationBarProps) {
  if (props.total === undefined) return { shown: props.loadedCount, more: props.hasMore };
  return { shown: Math.min(props.total, props.page * props.pageSize), more: props.page < props.totalPages };
}

const IDLE: LoadMoreState = { isPending: false, isError: false, retry: () => undefined };

/** The end of a long list: says how much is on screen and brings in the rest while scrolling. */
export function PaginationBar(props: PaginationBarProps) {
  const { page, total, onPageChange, loadMore = IDLE, "data-testid": testId = "pagination-bar" } = props;
  const { t } = useModuleTranslation(panelsCatalog);
  const { noun = t("panels.items"), ariaLabel = t("panels.loadMoreOf", { noun }) } = props;
  const marker = useRef<HTMLElement>(null);
  const { shown, more } = listProgress(props);
  const loadNext = () => onPageChange(page + 1);
  useLoadOnApproach(marker, { step: page, enabled: more && !loadMore.isPending && !loadMore.isError, load: loadNext });
  // Consumers render their own empty-result row, and a list that fits in one step needs no summary.
  if (shown <= 0 || (page <= 1 && !more)) return null;

  return (
    <nav
      ref={marker}
      aria-label={ariaLabel}
      className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t px-2 py-3"
      data-testid={testId}
    >
      <p className="text-sm text-muted-foreground" aria-live="polite">
        <LoadedSummary shown={shown} total={total} noun={noun} />
      </p>
      <NextStep loadMore={loadMore} more={more} loadNext={loadNext} />
    </nav>
  );
}

function NextStep({ loadMore, more, loadNext }: { loadMore: LoadMoreState; more: boolean; loadNext: () => void }) {
  const { t } = useModuleTranslation(panelsCatalog);
  if (loadMore.isError) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2" role="alert">
        <span className="text-sm text-destructive">{t("panels.couldNotLoadMore")}</span>
        <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-8" onClick={loadMore.retry}>
          {t("panels.retry")}
        </Button>
      </div>
    );
  }
  if (loadMore.isPending) {
    return (
      <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-8" disabled>
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {t("panels.loading")}
      </Button>
    );
  }
  if (!more) return null;
  return (
    <Button type="button" variant="outline" size="sm" className="min-h-11 sm:min-h-8" onClick={loadNext}>
      {t("panels.loadMore")}
    </Button>
  );
}

function LoadedSummary({ shown, total, noun }: { shown: number; total: number | undefined; noun: string }) {
  const { tNode } = useModuleTranslation(panelsCatalog);
  return (
    <>
      {tNode("panels.showing", {
        value: "1",
        value2: shown.toLocaleString(),
        value3: total !== undefined && <TotalOf total={total} />,
        noun,
      })}
    </>
  );
}

function TotalOf({ total }: { total: number }) {
  const { t } = useModuleTranslation(panelsCatalog);
  return <> {t("panels.of", { total: total.toLocaleString() })}</>;
}
