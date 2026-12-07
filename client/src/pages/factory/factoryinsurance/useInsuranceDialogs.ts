// Extracted from ../useFactoryInsuranceState.tsx: which Insurance dialog is open
// and for which member, held in one reducer instead of eight useState fields.
import { useMemo, useReducer, type SetStateAction } from "react";
import type { InsuranceMember } from "./types";

export interface InsuranceDialogs {
  showAddDialog: boolean;
  showImportDialog: boolean;
  showClearDialog: boolean;
  showGenDialog: boolean;
  editMember: InsuranceMember | null;
  statementMember: InsuranceMember | null;
  deleteMember: InsuranceMember | null;
  genMonth: number;
  genYear: number;
}

type DialogAction = {
  [K in keyof InsuranceDialogs]: { field: K; value: SetStateAction<InsuranceDialogs[K]> };
}[keyof InsuranceDialogs];

export const initialInsuranceDialogs = (): InsuranceDialogs => {
  const now = new Date();
  return {
    showAddDialog: false,
    showImportDialog: false,
    showClearDialog: false,
    showGenDialog: false,
    editMember: null,
    statementMember: null,
    deleteMember: null,
    genMonth: now.getMonth() + 1,
    genYear: now.getFullYear(),
  };
};

export function insuranceDialogsReducer(state: InsuranceDialogs, action: DialogAction): InsuranceDialogs {
  const current = state[action.field];
  const next =
    typeof action.value === "function"
      ? (action.value as (previous: typeof current) => typeof current)(current)
      : action.value;
  return Object.is(current, next) ? state : { ...state, [action.field]: next };
}

export function useInsuranceDialogs() {
  const [dialogs, dispatch] = useReducer(insuranceDialogsReducer, undefined, initialInsuranceDialogs);
  const setters = useMemo(() => {
    const set =
      <K extends keyof InsuranceDialogs>(field: K) =>
      (value: SetStateAction<InsuranceDialogs[K]>) =>
        dispatch({ field, value } as DialogAction);
    return {
      setShowAddDialog: set("showAddDialog"),
      setShowImportDialog: set("showImportDialog"),
      setShowClearDialog: set("showClearDialog"),
      setShowGenDialog: set("showGenDialog"),
      setEditMember: set("editMember"),
      setStatementMember: set("statementMember"),
      setDeleteMember: set("deleteMember"),
      setGenMonth: set("genMonth"),
      setGenYear: set("genYear"),
    };
  }, []);
  return { ...dialogs, ...setters };
}
