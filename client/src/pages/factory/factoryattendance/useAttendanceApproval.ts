import { useCallback, useState } from "react";

/** A save that touches earlier days waits here until an administrator approves it. */
export function useAttendanceApproval<TRecord>() {
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalDates, setApprovalDates] = useState<string[]>([]);
  const [pendingApprovalRecords, setPendingApprovalRecords] = useState<TRecord[] | null>(null);

  const requestApproval = useCallback((dates: string[], records: TRecord[]) => {
    setApprovalDates(dates);
    setPendingApprovalRecords(records);
    setApprovalOpen(true);
  }, []);
  const closeApproval = () => {
    setApprovalOpen(false);
    setPendingApprovalRecords(null);
  };

  return {
    approvalDialog: { approvalOpen, setApprovalOpen, approvalDates },
    pendingApprovalRecords,
    requestApproval,
    closeApproval,
  };
}
