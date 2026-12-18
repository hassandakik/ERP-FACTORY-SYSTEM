// Extracted from ./SpPOImport.tsx
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { SP_CONTAINER_EXCEL_IMPORT_PARSE_PATH, type SpExcelImportContainer } from "@shared/spContainerExcelImport";
import { FRESH_START_OTW_SOURCE_NAME } from "@shared/goldenCoastOtwSource";
import type { Supplier } from "@shared/schema";
import { requestId, spImportWords, spPost, type ParsedFile, type Validation } from "./SpPOImportSpPost";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
export function useSpPOImportData() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const { language } = useApplicationLanguage();
  const copy = spImportWords[language];
  const [file, setFile] = useState<File | null>(null);
  const [parseKey, setParseKey] = useState(requestId);
  const [importKey, setImportKey] = useState(requestId);
  const [parsedCompanyId, setParsedCompanyId] = useState<number | null>(null);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [supplierId, setSupplierId] = useState("");
  const [containerNumber, setContainerNumber] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(toIsoLocalDate(new Date()));
  const [validation, setValidation] = useState<Validation | null>(null);

  const { data: suppliers = [], isLoading: suppliersLoading } = useQuery<Supplier[]>({
    queryKey: companyQueryKey(API.suppliers.list.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const selected = parsed?.containers[selectedIndex] ?? null;
  const freshStartOtw = parsed?.freshStartOtwSource === true;
  const companyMatches = Boolean(selectedCompany?.id && parsedCompanyId === selectedCompany.id);

  function invalidateValidation() {
    setValidation(null);
    setImportKey(requestId());
  }
  function selectContainer(index: number, containers: SpExcelImportContainer[]) {
    const c = containers[index];
    setSelectedIndex(index);
    setSupplierId(c.supplierId ? String(c.supplierId) : "");
    setContainerNumber(c.containerNumber);
    setInvoiceNumber(c.suggestedInvoiceNumber);
    invalidateValidation();
  }
  function payload() {
    if (!selected) throw new Error(copy.firstParse);
    const supplier = suppliers.find((s) => String(s.id) === supplierId);
    return {
      importSource: "excel",
      supplierId: freshStartOtw ? null : Number(supplierId),
      supplierName: freshStartOtw ? FRESH_START_OTW_SOURCE_NAME : (supplier?.legalName ?? ""),
      containerNumber: containerNumber.trim(),
      invoiceNumber: invoiceNumber.trim(),
      invoiceDate,
      invoiceTotalUsd: selected.invoiceTotalUsd.toFixed(2),
      discountPct: String(selected.discountPct),
      freightEstimateUsd: String(selected.freightEstimateUsd),
      surchargeUsd: String(selected.surchargeUsd),
      fumigationUsd: String(selected.fumigationUsd),
      documentChargesUsd: String(selected.documentChargesUsd),
      notes: selected.notes,
      lines: selected.lines.map((line) => ({
        articleCode: line.articleCode,
        description: line.description,
        qty: String(line.qty),
        unitRateUsd: String(line.unitRateUsd),
        stockItemId: line.stockItemId,
      })),
    };
  }

  const parseMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(copy.chooseFile);
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(SP_CONTAINER_EXCEL_IMPORT_PARSE_PATH, {
        method: "POST",
        credentials: "include",
        headers: { "X-Idempotency-Key": parseKey },
        body: form,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || data.errors?.join("; ") || copy.excelReadError);
      return data as ParsedFile;
    },
    onSuccess: (data) => {
      if (!data.containers.length) {
        toast({ title: copy.emptyFile, variant: "destructive" });
        return;
      }
      setParsed(data);
      setParsedCompanyId(selectedCompany?.id ?? null);
      selectContainer(0, data.containers);
      toast({ title: copy.fileParsed, description: copy.parsedHint });
    },
    onError: (error: Error) =>
      toast({ title: copy.excelParseFailed, description: error.message, variant: "destructive" }),
  });

  const validateMutation = useMutation({
    mutationFn: async (request: ReturnType<typeof payload>) => {
      return spPost<Validation>("/api/sp/containers/import-excel/validate", request, requestId());
    },
    onSuccess: (data, request) => {
      // An older response must not validate changed supplier, date, or amounts.
      if (JSON.stringify(request) !== JSON.stringify(payload())) return;
      setValidation(data);
      toast({
        title: data.errors.length ? copy.validationFailed : copy.validationPassedToast,
        description: data.errors.length ? data.errors.join("; ") : copy.ready,
        variant: data.errors.length ? "destructive" : "default",
      });
    },
    onError: (error: Error) =>
      toast({ title: copy.validationFailed, description: error.message, variant: "destructive" }),
  });
  const importMutation = useMutation({
    mutationFn: async () => {
      // Golden Coast retired the generic SP mutation after September 1.
      // Keep ordinary Supplier Partners on the legacy SP importer, but send
      // Fresh Start-owned GC containers through the supported Phase 8 flow.
      return spPost<{ id?: number; container?: { id: number } }>(
        freshStartOtw ? "/api/sp/golden-coast/phase8/containers/import-excel" : "/api/sp/containers",
        payload(),
        importKey
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/containers"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/report/payable"] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      toast({ title: copy.containerImported, description: copy.posted });
      navigate("/containers");
    },
    onError: (error: Error) => toast({ title: copy.importFailed, description: error.message, variant: "destructive" }),
  });
  return {
    navigate,
    copy,
    file,
    setFile,
    setParseKey,
    setParsedCompanyId,
    parsed,
    setParsed,
    selectedIndex,
    supplierId,
    setSupplierId,
    containerNumber,
    setContainerNumber,
    invoiceNumber,
    setInvoiceNumber,
    invoiceDate,
    setInvoiceDate,
    validation,
    suppliers,
    suppliersLoading,
    selected,
    freshStartOtw,
    companyMatches,
    invalidateValidation,
    selectContainer,
    payload,
    parseMutation,
    validateMutation,
    importMutation,
  };
}
