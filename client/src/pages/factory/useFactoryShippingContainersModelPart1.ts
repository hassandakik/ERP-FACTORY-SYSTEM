// Extracted from ./FactoryShippingContainersModel.ts
import { useState, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { type DocsFilter } from "./factoryshippingcontainers/components/FilterPanel";
import { type ShippingQuickMode } from "./factoryshippingcontainers/components/ShippingStatusChips";

export function useFactoryShippingContainersModelPart1() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const [filterDocs, setFilterDocs] = useState<DocsFilter>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [destinationFilter, setDestinationFilter] = useState("all");
  const [shippingCompanyFilter, setShippingCompanyFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [quickMode, setQuickMode] = useState<ShippingQuickMode>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showFilters, setShowFilters] = useState(false);
  const [docsRowId, setDocsRowId] = useState<number | null>(null);
  const [waRowId, setWaRowId] = useState<number | null>(null);
  const shippingInvoiceInputRef = useRef<HTMLInputElement>(null);
  const [shippingInvoiceUploadingId, setShippingInvoiceUploadingId] = useState<number | null>(null);
  const [doneExpanded, setDoneExpanded] = useState(false);
  const [donePage, setDonePage] = useState(1);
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
