import { useState } from "react";
import { toIsoLocalDate } from "@/lib/format/dates";

/** One advance date and cash account for many workers, each with their own amount. */
export function useBulkAdvanceForm() {
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    advanceDate: toIsoLocalDate(new Date()),
    cashAccountId: "",
    repaymentType: "salary_deduction" as string,
    notes: "",
  });
  const [bulkAmounts, setBulkAmounts] = useState<Record<number, string>>({});
  const [bulkSelected, setBulkSelected] = useState<Set<number>>(new Set());
  return {
    bulkOpen,
    setBulkOpen,
    bulkForm,
    setBulkForm,
    bulkAmounts,
    setBulkAmounts,
    bulkSelected,
    setBulkSelected,
  };
}
