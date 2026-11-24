// Extracted from ./useFactoryWorkersModel.tsx: roster filters, queries and worker state for the Factory Workers page.
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { emptyForm } from "./utils";
import type { FactoryWorkerRecord } from "./useFactoryWorkersModel";
import { isHandledGlobally, getErrorMessage } from "./factoryWorkerErrors";
import { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import { useFactoryWorkersCategoryMutations } from "./useFactoryWorkersCategoryMutations";
import { useFactoryWorkersCategoryEditor } from "./useFactoryWorkersCategoryEditor";
import { useFactoryWorkersImportAndReactivate } from "./useFactoryWorkersImportAndReactivate";

export function useFactoryWorkersRosterModel() {
  const factoryWorkersRosterState = useFactoryWorkersRosterState();
  const {
    showWorkersList,
    showCategories,
    setLocation,
    toast,
    recordChanges,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    filtersOpen,
    setFiltersOpen,
    positionFilter,
    setPositionFilter,
    locationFilter,
    setLocationFilter,
    nationalityFilter,
    setNationalityFilter,
    salaryTypeFilter,
    setSalaryTypeFilter,
    salaryRangeFilter,
    setSalaryRangeFilter,
    transportFilter,
    setTransportFilter,
    advanceFilter,
    setAdvanceFilter,
    createOpen,
    setCreateOpen,
    editingWorker,
    setEditingWorker,
    formData,
    setFormData,
    importLoading,
    setImportLoading,
    nationalityOpen,
    setNationalityOpen,
    fileInputRef,
    endContractWorker,
    setEndContractWorker,
    endStep,
    setEndStep,
    endStart,
    setEndStart,
    endEnd,
    setEndEnd,
    endCalculating,
    setEndCalculating,
    endResult,
    setEndResult,
    endCashAccountId,
    setEndCashAccountId,
    endSubmitting,
    setEndSubmitting,
    cashAccounts,
    workers,
    isLoading,
    docCounts,
    savedNationalities,
    amountDue,
    categoryDialogOpen,
    setCategoryDialogOpen,
    editingCategory,
    setEditingCategory,
    catName,
    setCatName,
    catWorkerIds,
    setCatWorkerIds,
    categories,
  } = factoryWorkersRosterState;

  const factoryWorkersCategoryMutations = useFactoryWorkersCategoryMutations({
    setCategoryDialogOpen,
    toast,
    recordChanges,
  });
  const { createCatMutation, updateCatMutation, deleteCatMutation } = factoryWorkersCategoryMutations;

  const factoryWorkersCategoryEditor = useFactoryWorkersCategoryEditor({
    setEditingCategory,
    setCatName,
    setCatWorkerIds,
    setCategoryDialogOpen,
    catName,
    toast,
    workers,
    catWorkerIds,
    editingCategory,
    updateCatMutation,
    createCatMutation,
  });
  const { openNewCategory, openEditCategory, toggleCatWorker, handleSaveCategory } = factoryWorkersCategoryEditor;
  // ── End Categories ─────────────────────────────────────────────────────────

  const createMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      const res = await factoryApiRequest("POST", "/api/factory/workers", { ...data });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Worker added" });
      resetForm();
      setCreateOpen(false);
    },
    onError: (err: Error) => {
      if (isHandledGlobally(err)) return;
      toast({ title: "Save failed", description: getErrorMessage(err), variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: typeof formData }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("PATCH", `/api/factory/workers/${id}`, { ...data });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/factory/worker-categories"] });
      toast({ title: "Worker updated" });
      resetForm();
      setEditingWorker(null);
    },
    onError: (err: Error) => {
      if (isHandledGlobally(err)) return;
      toast({ title: "Update failed", description: getErrorMessage(err), variant: "destructive" });
    },
  });

  const factoryWorkersImportAndReactivate = useFactoryWorkersImportAndReactivate({
    recordChanges,
    toast,
    setImportLoading,
  });
  const { reactivateMutation, handleImportFile } = factoryWorkersImportAndReactivate;

  const resetForm = () => setFormData({ ...emptyForm });

  const openEdit = (w: FactoryWorkerRecord) => {
    setEditingWorker(w);
    setFormData({
      fullName: w.fullName || "",
      fatherName: w.fatherName || "",
      motherName: w.motherName || "",
      nationalId: w.nationalId || "",
      passportNumber: w.passportNumber || "",
      dateOfBirth: w.dateOfBirth || "",
      gender: w.gender || "",
      nationality: w.nationality || "",
      maritalStatus: w.maritalStatus || "",
      numberOfChildren: w.numberOfChildren ?? 0,
      phone1: w.phone1 || "",
      phone2: w.phone2 || "",
      emergencyContactName: w.emergencyContactName || "",
      emergencyContactPhone: w.emergencyContactPhone || "",
      address: w.address || "",
      city: w.city || "",
      country: w.country || "",
      position: w.position || "",
      department: w.department || "",
      dateJoined: w.dateJoined || "",
      contractStartDate: w.contractStartDate || "",
      contractEndDate: w.contractEndDate || "",
      salaryType: w.salaryType || "Monthly",
      baseSalary: w.baseSalary || "",
      perBaleRate: w.perBaleRate || "",
      perKgRate: w.perKgRate || "",
      overtimeRate: w.overtimeRate || "",
      shiftType: w.shiftType || "",
      payFrequency: w.payFrequency || "Monthly",
      hourlyRate: w.hourlyRate || "",
      weeklySalary: w.weeklySalary || "",
      biWeeklySalary: w.biWeeklySalary || "",
      transportAllowance: w.transportAllowance || "",
      visaNumber: w.visaNumber || "",
      visaExpiry: w.visaExpiry || "",
      workPermitNumber: w.workPermitNumber || "",
      workPermitExpiry: w.workPermitExpiry || "",
      residentialPermit: w.residentialPermit || "",
      residentialPermitExpiry: w.residentialPermitExpiry || "",
      bankName: w.bankName || "",
      bankAccountNumber: w.bankAccountNumber || "",
      paymentMethod: w.paymentMethod || "Cash",
      notes: w.notes || "",
    });
  };

  return {
    showWorkersList,
    showCategories,
    setLocation,
    toast,
    recordChanges,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    filtersOpen,
    setFiltersOpen,
    positionFilter,
    setPositionFilter,
    locationFilter,
    setLocationFilter,
    nationalityFilter,
    setNationalityFilter,
    salaryTypeFilter,
    setSalaryTypeFilter,
    salaryRangeFilter,
    setSalaryRangeFilter,
    transportFilter,
    setTransportFilter,
    advanceFilter,
    setAdvanceFilter,
    createOpen,
    setCreateOpen,
    editingWorker,
    setEditingWorker,
    formData,
    setFormData,
    importLoading,
    nationalityOpen,
    setNationalityOpen,
    fileInputRef,
    endContractWorker,
    setEndContractWorker,
    endStep,
    setEndStep,
    endStart,
    setEndStart,
    endEnd,
    setEndEnd,
    endCalculating,
    setEndCalculating,
    endResult,
    setEndResult,
    endCashAccountId,
    setEndCashAccountId,
    endSubmitting,
    setEndSubmitting,
    cashAccounts,
    workers,
    isLoading,
    docCounts,
    savedNationalities,
    amountDue,
    categoryDialogOpen,
    setCategoryDialogOpen,
    editingCategory,
    catName,
    setCatName,
    catWorkerIds,
    categories,
    createCatMutation,
    updateCatMutation,
    deleteCatMutation,
    openNewCategory,
    openEditCategory,
    toggleCatWorker,
    handleSaveCategory,
    createMutation,
    updateMutation,
    reactivateMutation,
    handleImportFile,
    resetForm,
    openEdit,
  };
}
