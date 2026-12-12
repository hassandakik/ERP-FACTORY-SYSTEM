import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryShippingContainersModel.ts
import { useState, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { type DocsFilter } from "../factoryshippingcontainers/components/FilterPanel";
import { type ShippingQuickMode } from "../factoryshippingcontainers/components/ShippingStatusChips";

const useView = scopedHistoryViewState("factory-shipping");

export function useFactoryShippingContainersFilters() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [search, setSearch] = useView("search", "");
  const [filterDocs, setFilterDocs] = useView<DocsFilter>("filterDocs", "all");
  const [filterStatus, setFilterStatus] = useView<string>("filterStatus", "all");
  const [destinationFilter, setDestinationFilter] = useView("destinationFilter", "all");
  const [shippingCompanyFilter, setShippingCompanyFilter] = useView("shippingCompanyFilter", "all");
  const [dateFrom, setDateFrom] = useView("dateFrom", "");
  const [dateTo, setDateTo] = useView("dateTo", "");
  const [quickMode, setQuickMode] = useView<ShippingQuickMode>("quickMode", "all");
  const [page, setPage] = useView("page", 1);
  const [pageSize, setPageSize] = useView("pageSize", 10);
  const [showFilters, setShowFilters] = useView("showFilters", false);
  const [docsRowId, setDocsRowId] = useState<number | null>(null);
  const [waRowId, setWaRowId] = useState<number | null>(null);
  const shippingInvoiceInputRef = useRef<HTMLInputElement>(null);
  const [shippingInvoiceUploadingId, setShippingInvoiceUploadingId] = useState<number | null>(null);
  const [doneExpanded, setDoneExpanded] = useView("doneExpanded", false);
  const [donePage, setDonePage] = useView("donePage", 1);
  const [pendingDoneId, setPendingDoneId] = useState<number | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  return {
    toast,
    navigate,
    search,
    setSearch,
    filterDocs,
    setFilterDocs,
    filterStatus,
    setFilterStatus,
    destinationFilter,
    setDestinationFilter,
    shippingCompanyFilter,
    setShippingCompanyFilter,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    quickMode,
    setQuickMode,
    page,
    setPage,
    pageSize,
    setPageSize,
    showFilters,
    setShowFilters,
    docsRowId,
    setDocsRowId,
    waRowId,
    setWaRowId,
    shippingInvoiceInputRef,
    shippingInvoiceUploadingId,
    setShippingInvoiceUploadingId,
    doneExpanded,
    setDoneExpanded,
    donePage,
    setDonePage,
    pendingDoneId,
    setPendingDoneId,
    pendingDeleteId,
    setPendingDeleteId,
  };
}
