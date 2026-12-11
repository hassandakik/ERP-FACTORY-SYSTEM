// Extracted from ./usePropertyRentalPageState.tsx
import { useState } from "react";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import type { Props } from "./property-rental/types";
import { useRentalCashAccounts, useRentalUnits } from "@/hooks/rental/useRentalUnits";
import { useRentalReconciliationPayments } from "@/hooks/rental/useRentalPayments";
import { getRentalModulePolicy } from "@/pages/properties/config/rentalModulePolicy";
import { hasHassanPropertiesHistoricalReportingPolicy } from "@/pages/properties/config/historicalRentReportingPolicy";
import type { ReconciliationSnapshot } from "./property-rental/components/PaymentsReconciliation";

export function usePropertyRentalPageUiState(rentalModule: Props["rentalModule"], unitType: Props["unitType"]) {
  const { selectedCompany } = useCompany();
  const rentalPolicy = getRentalModulePolicy(rentalModule);
  const apiBase = rentalPolicy.apiBase;
  const isPropertiesRental = rentalPolicy.usesPropertiesReconciliation;
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [openUnitId, setOpenUnitId] = useState<number | null>(null);
  const [createUnitOpen, setCreateUnitOpen] = useState(false);
  const [confirmDeleteUnitId, setConfirmDeleteUnitId] = useState<number | null>(null);
  const [renameGroup, setRenameGroup] = useState<{ name: string; unitId: number; count: number } | null>(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [historyReconciliation, setHistoryReconciliation] = useState<ReconciliationSnapshot | null>(null);

  const unitsQuery = useRentalUnits(apiBase, selectedCompany?.id, unitType);
  const { data: units = [], isLoading } = unitsQuery;

  // Read-only accounting presentation shared with the Payments Log.
  // The historical cutoff alone excludes the later ALI cash ledger balance.
  const showHistoricalPaid =
    isPropertiesRental && unitType === "WAREHOUSE" && hasHassanPropertiesHistoricalReportingPolicy(selectedCompany);
  const {
    data: historicalPayments = [],
    isLoading: historicalLoading,
    isError: historicalError,
  } = useRentalReconciliationPayments(apiBase, selectedCompany?.id, showHistoricalPaid);

  const { data: cashAccounts = [] } = useRentalCashAccounts(apiBase, selectedCompany?.id);
  return {
    selectedCompany,
    apiBase,
    isPropertiesRental,
    toast,
    navigate,
    openUnitId,
    setOpenUnitId,
    createUnitOpen,
    setCreateUnitOpen,
    confirmDeleteUnitId,
    setConfirmDeleteUnitId,
    renameGroup,
    setRenameGroup,
    newGroupName,
    setNewGroupName,
    historyReconciliation,
    setHistoryReconciliation,
    units,
    unitsQuery,
    isLoading,
    showHistoricalPaid,
    historicalPayments,
    historicalLoading,
    historicalError,
    cashAccounts,
  };
}
