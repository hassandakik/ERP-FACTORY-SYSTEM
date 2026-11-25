import { useHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryShippingContainersModel.ts
import { useState, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { type DocsFilter } from "./factoryshippingcontainers/components/FilterPanel";
import { type ShippingQuickMode } from "./factoryshippingcontainers/components/ShippingStatusChips";

export function useFactoryShippingContainersFilters() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [search, setSearch] = useHistoryViewState("factory-shipping:search", "");
  const [filterDocs, setFilterDocs] = useHistoryViewState<DocsFilter>("factory-shipping:filterDocs", "all");
  const [filterStatus, setFilterStatus] = useHistoryViewState<string>("factory-shipping:filterStatus", "all");
  const [destinationFilter, setDestinationFilter] = useHistoryViewState("factory-shipping:destinationFilter", "all");
  const [shippingCompanyFilter, setShippingCompanyFilter] = useHistoryViewState("factory-shipping:shippingCompanyFilter", "all");
  const [dateFrom, setDateFrom] = useHistoryViewState("factory-shipping:dateFrom", "");
  const [dateTo, setDateTo] = useHistoryViewState("factory-shipping:dateTo", "");
  const [quickMode, setQuickMode] = useHistoryViewState<ShippingQuickMode>("factory-shipping:quickMode", "all");
  const [page, setPage] = useHistoryViewState("factory-shipping:page", 1);
  const [pageSize, setPageSize] = useHistoryViewState("factory-shipping:pageSize", 10);
  const [showFilters, setShowFilters] = useHistoryViewState("factory-shipping:showFilters", false);
  const [docsRowId, setDocsRowId] = useState<number | null>(null);
  const [waRowId, setWaRowId] = useState<number | null>(null);
  const shippingInvoiceInputRef = useRef<HTMLInputElement>(null);
  const [shippingInvoiceUploadingId, setShippingInvoiceUploadingId] = useState<number | null>(null);
  const [doneExpanded, setDoneExpanded] = useHistoryViewState("factory-shipping:doneExpanded", false);
  const [donePage, setDonePage] = useHistoryViewState("factory-shipping:donePage", 1);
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
