import { PaginationBar, type LoadMoreState } from "@/components/PaginationBar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

export interface ErpListPaginationProps {
  /** Pages loaded so far. */
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems: number;
  pageSize: number;
  loadMore?: LoadMoreState;
}

/**
 * The end of a shared ERP list: loads the next page as the reader nears it. Pages still own their
 * query and page state; this component never fetches or modifies records.
 */
export function ErpListPagination({ totalItems, ...paging }: ErpListPaginationProps) {
  const { t } = useModuleTranslation(panelsCatalog);
  return <PaginationBar {...paging} total={totalItems} ariaLabel={t("panels.tablePagination")} />;
}
