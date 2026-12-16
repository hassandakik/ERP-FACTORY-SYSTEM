import { postPropertiesWorkbook } from "./postPropertiesWorkbook";
import { usePropertiesStockReview } from "./usePropertiesStockReview";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { useToast } from "@/hooks/use-toast";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { queryClient } from "@/lib/queryClient";
import { PROPERTIES_PO_IMPORT_ERRORS, propertiesPoImportText } from "@/i18n/propertiesPoImportTranslations";
import {
  initializePropertiesDestinations,
  type PropertiesContainerDestinations,
  updatePropertiesDefaultDestination,
  validatePropertiesImportSelections,
} from "./propertiesDestinationSelections";
import {
  API,
  postForm,
  type ImportOutcome,
  type TradingSetup,
  type WorkbookPreview,
} from "./PropertiesIntercompanyPOImportTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
export function usePropertiesIntercompanyPOImportState() {
  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const copy = propertiesPoImportText(useApplicationLanguageCode());
  const companyId = selectedCompany?.id ?? 0;
  const canConfigureTrading = ["Owner", "Developer"].includes(selectedCompany?.role ?? "");
  const activeCompanyId = useRef(companyId);
  activeCompanyId.current = companyId;

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<WorkbookPreview | null>(null);
  const [previewCompanyId, setPreviewCompanyId] = useState<number | null>(null);
  const [supplierId, setSupplierId] = useState("");
  const [importDate, setImportDate] = useState(toIsoLocalDate(new Date()));
  const [defaultDestinationId, setDefaultDestinationId] = useState("");
  const [destinations, setDestinations] = useState<PropertiesContainerDestinations>({});
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [fileInputVersion, setFileInputVersion] = useState(0);
  const {
    data: setup,
    isPending: setupLoading,
    error: setupError,
  } = useQuery<TradingSetup>({
    queryKey: companyQueryKey(`${API}/setup`, companyId),
    enabled: companyId > 0 && selectedCompany?.companyType === "properties",
    queryFn: async () => {
      const response = await fetch(`${API}/setup`, { credentials: "include" });
      if (!response.ok) {
        const error = await response.json().catch(() => ({
          message: PROPERTIES_PO_IMPORT_ERRORS.setupUnavailable,
        }));
        throw new Error(error.message || PROPERTIES_PO_IMPORT_ERRORS.setupUnavailable);
      }
      return (await response.json()) as TradingSetup;
    },
    staleTime: 0,
  });

  const activeFile = useRef(file);
  activeFile.current = file;
  const { currentStockReview, stockSignature, verifyStockMutation, setStockReview } = usePropertiesStockReview({
    companyId,
    supplierId,
    file,
    preview,
    previewCompanyId,
    destinations,
    setup,
    copy,
  });
  // A preview is never carried into a different company or restored from
  // session storage: the original bytes must accompany the verified import.
  useEffect(() => {
    setFile(null);
    setPreview(null);
    setPreviewCompanyId(null);
    setSupplierId("");
    setDefaultDestinationId("");
    setDestinations({});
    setOutcome(null);
    setStockReview(null);
  }, [companyId, setStockReview]);

  const previewMutation = useMutation({
    mutationFn: async ({ selectedFile }: { selectedFile: File; requestedCompanyId: number }) => {
      const body = new FormData();
      body.append("file", selectedFile);
      return postForm<WorkbookPreview>(`${API}/preview`, body);
    },
    onSuccess: (parsed, variables) => {
      if (variables.selectedFile !== activeFile.current || variables.requestedCompanyId !== activeCompanyId.current)
        return;
      setPreview(parsed);
      setPreviewCompanyId(variables.requestedCompanyId);
      setDestinations(
        initializePropertiesDestinations(
          parsed.containers.map((container) => container.containerNumber),
          defaultDestinationId
        )
      );
      setOutcome(null);
      toast({
        title: copy.parsed,
        description: [parsed.containers.length, copy.container.toLowerCase()].join(" "),
      });
    },
    onError: (error: Error) =>
      toast({
        title: copy.failure,
        description: error.message,
        variant: "destructive",
      }),
  });

  const importMutation = useMutation({
    mutationFn: (requestedCompanyId: number) =>
      postPropertiesWorkbook(requestedCompanyId, {
        activeCompanyId,
        file,
        preview,
        previewCompanyId,
        supplierId,
        importDate,
        setup,
        destinations,
        canConfigureTrading,
        copy,
      }),
    onSuccess: async ({ result, requestedCompanyId }) => {
      if (activeCompanyId.current !== requestedCompanyId) {
        await queryClient.invalidateQueries({
          queryKey: companyQueryKey(`${API}/trades`, requestedCompanyId),
        });
        return;
      }
      setOutcome(result);
      setPreview(null);
      setFile(null);
      setFileInputVersion((version) => version + 1);
      setDestinations({});
      setStockReview(null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: companyQueryKey(`${API}/setup`, companyId),
        }),
        queryClient.invalidateQueries({ queryKey: ["/api/containers"] }),
        queryClient.invalidateQueries({
          queryKey: companyQueryKey(`${API}/trades`, companyId),
        }),
      ]);
      toast({ title: copy.imported, description: copy.completeMessage });
    },
    onError: (error: Error) =>
      toast({
        title: copy.failure,
        description: error.message,
        variant: "destructive",
      }),
  });

  const changeFile = (next: File | null) => {
    setFile(next);
    setStockReview(null);
    setPreview(null);
    setPreviewCompanyId(null);
    setDestinations({});
    setOutcome(null);
  };
  const changeDefault = (next: string) => {
    setDefaultDestinationId(next);
    setDestinations((previous) => updatePropertiesDefaultDestination(previous, next));
  };

  const canPost =
    Boolean(file && preview && previewCompanyId === companyId && supplierId) &&
    Boolean(setup?.destinations.length) &&
    !importMutation.isPending &&
    !previewMutation.isPending &&
    !verifyStockMutation.isPending &&
    !setupLoading;
  const readyToPost = (() => {
    if (!canPost || !preview || !setup) return false;
    try {
      validatePropertiesImportSelections(
        preview.containers,
        destinations,
        new Set(setup.destinations.map((destination) => destination.id))
      );
      return true;
    } catch {
      return false;
    }
  })();
  return {
    canConfigureTrading,
    changeDefault,
    changeFile,
    companyId,
    copy,
    currentStockReview,
    defaultDestinationId,
    destinations,
    file,
    fileInputVersion,
    importDate,
    importMutation,
    navigate,
    outcome,
    preview,
    previewCompanyId,
    previewMutation,
    readyToPost,
    setDestinations,
    setImportDate,
    setPreview,
    setPreviewCompanyId,
    setSupplierId,
    setup,
    setupError,
    setupLoading,
    stockSignature,
    supplierId,
    verifyStockMutation,
  };
}
