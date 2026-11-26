import { useState } from "react";
import type { ReportAccountIdentity, ReportSourceId } from "@shared/reportBuilder/dataSources";
import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import type { FxMode, ManualEntry } from "./sourceBindingModel";

/** In-progress manual input key, kept across source changes like the rest of the form. */
function useManualKeyDraft() {
  const [manualEntries, setManualEntries] = useState<ManualEntry[]>([]);
  const [manualKey, setManualKey] = useState(""),
    [manualKind, setManualKind] = useState<ManualEntry["kind"]>("money"),
    [manualUnit, setManualUnit] = useState("");
  return {
    manualEntries,
    setManualEntries,
    manualKey,
    setManualKey,
    manualKind,
    setManualKind,
    manualUnit,
    setManualUnit,
  };
}
function usePeriodDraft() {
  const [period, setPeriod] = useState<TemplateBinding["period"]["mode"]>("report-date");
  const [from, setFrom] = useState(""),
    [asOf, setAsOf] = useState("");
  return { period, setPeriod, from, setFrom, asOf, setAsOf };
}
function useFxDraft() {
  const [fxMode, setFxMode] = useState<FxMode>("native"),
    [currency, setCurrency] = useState(""),
    [age, setAge] = useState("30");
  return { fxMode, setFxMode, currency, setCurrency, age, setAge };
}
export function useSourceMappingDraft() {
  const [source, setSource] = useState<ReportSourceId | "">("");
  const [companyIds, setCompanies] = useState<number[]>([]);
  const [members, setMembers] = useState<ReportAccountIdentity[]>([]);
  const [ids, setIds] = useState(""),
    [maxRows, setMaxRows] = useState("5000");
  const [error, setError] = useState("");
  const [allRecords, setAllRecords] = useState(false);
  const manual = useManualKeyDraft();
  const periodDraft = usePeriodDraft();
  const fx = useFxDraft();
  /** Selecting a source clears every source-specific choice. */
  function selectSource(id: ReportSourceId | "") {
    setSource(id);
    setCompanies([]);
    setMembers([]);
    setIds("");
    periodDraft.setPeriod("report-date");
    periodDraft.setFrom("");
    periodDraft.setAsOf("");
    setError("");
    setAllRecords(false);
    manual.setManualEntries([]);
    manual.setManualKey("");
    manual.setManualUnit("");
  }
  function resetAfterAdd() {
    setError("");
    setMembers([]);
    setCompanies([]);
    setIds("");
    setSource("");
    manual.setManualEntries([]);
    setAllRecords(false);
  }
  return {
    ...manual,
    ...periodDraft,
    ...fx,
    source,
    companyIds,
    setCompanies,
    members,
    setMembers,
    ids,
    setIds,
    maxRows,
    setMaxRows,
    error,
    setError,
    allRecords,
    setAllRecords,
    selectSource,
    resetAfterAdd,
  };
}
export type SourceMappingDraft = ReturnType<typeof useSourceMappingDraft>;
