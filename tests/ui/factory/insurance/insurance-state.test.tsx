import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  emptyExtraChargeForm,
  extraChargeReducer,
  localToday,
} from "@/pages/factory/factoryinsurance/useInsuranceExtraCharges";
import {
  initialInsuranceDialogs,
  insuranceDialogsReducer,
  useInsuranceDialogs,
} from "@/pages/factory/factoryinsurance/useInsuranceDialogs";
import type { InsuranceMember } from "@/pages/factory/factoryinsurance/types";
import { UI_TEST_NOW } from "../../setup";

const member = { id: 7, name: "Amina" } as InsuranceMember;

describe("Insurance extra-charge form state", () => {
  it("starts empty on the local calendar day", () => {
    expect(localToday()).toBe("2026-06-15");
    expect(emptyExtraChargeForm()).toEqual({
      date: "2026-06-15",
      amount: "",
      drId: null,
      crId: null,
      drSearch: "",
      crSearch: "",
      drOpen: false,
      crOpen: false,
      notes: "",
    });
  });

  it("changes one field at a time and resets every field after posting", () => {
    let form = emptyExtraChargeForm();
    form = extraChargeReducer(form, { type: "set", field: "amount", value: "12.50" });
    form = extraChargeReducer(form, { type: "set", field: "drId", value: 3 });
    form = extraChargeReducer(form, { type: "set", field: "crOpen", value: true });
    expect(form).toMatchObject({ amount: "12.50", drId: 3, crOpen: true, crId: null, notes: "" });
    expect(extraChargeReducer(form, { type: "reset" })).toEqual(emptyExtraChargeForm());
  });

  it("keeps the same state object when a field is set to its current value", () => {
    const form = emptyExtraChargeForm();
    expect(extraChargeReducer(form, { type: "set", field: "notes", value: "" })).toBe(form);
  });
});

describe("Insurance dialog state", () => {
  it("opens no dialog and proposes the current month for generation", () => {
    expect(initialInsuranceDialogs()).toEqual({
      showAddDialog: false,
      showImportDialog: false,
      showClearDialog: false,
      showGenDialog: false,
      editMember: null,
      statementMember: null,
      deleteMember: null,
      genMonth: UI_TEST_NOW.getMonth() + 1,
      genYear: UI_TEST_NOW.getFullYear(),
    });
  });

  it("tracks each dialog independently through its setter", () => {
    const { result } = renderHook(() => useInsuranceDialogs());
    act(() => {
      result.current.setDeleteMember(member);
      result.current.setShowGenDialog(true);
      result.current.setGenMonth(2);
    });
    expect(result.current).toMatchObject({
      deleteMember: member,
      showGenDialog: true,
      genMonth: 2,
      editMember: null,
      showAddDialog: false,
    });
    act(() => result.current.setGenMonth((month) => month + 1));
    expect(result.current.genMonth).toBe(3);
    act(() => result.current.setDeleteMember(null));
    expect(result.current.deleteMember).toBeNull();
    expect(result.current.showGenDialog).toBe(true);
  });

  it("keeps setters stable across renders", () => {
    const { result, rerender } = renderHook(() => useInsuranceDialogs());
    const first = result.current.setEditMember;
    rerender();
    expect(result.current.setEditMember).toBe(first);
    const state = initialInsuranceDialogs();
    expect(insuranceDialogsReducer(state, { field: "showAddDialog", value: false })).toBe(state);
  });
});
