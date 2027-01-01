// Extracted from ./DailyRateModal.tsx
import { formatDate } from "@/lib/format";
import { useState, useEffect } from "react";
import { sessionKeys } from "@/lib/queryKeys";
import { exchangeRatePaths } from "@/lib/api/exchangeRatePaths";
import { apiRequest } from "@/lib/queryClient";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { companyRateValueSchema } from "@shared/companyRatePolicy";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { canSetDailyExchangeRate, OPEN_DAILY_RATE_EDITOR_EVENT } from "@/lib/exchangeRateEditors";
import {
  isDoneToday,
  markDoneToday,
  type DailyRateCompany,
  type DailyExchangeRate,
  type DailyRateModalProps,
} from "./DailyRateModalHelpers";

const rateFormSchema = z.object({
  rate: companyRateValueSchema,
});

export type RateFormData = z.infer<typeof rateFormSchema>;

export function useDailyRateModalState(companyId: DailyRateModalProps["companyId"]) {
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  // Opened from the "change today's rate" button rather than the daily check.
  const [changeMode, setChangeMode] = useState(false);
  // Every writing user is prompted until someone sets today's rate; the first
  // save applies to the whole company and closes the prompt for everyone.
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const canEditRate = canSetDailyExchangeRate(currentUser?.role, currentUser?.posViewOnly);

  const form = useForm<RateFormData>({
    resolver: zodResolver(rateFormSchema),
    defaultValues: {
      rate: "",
    },
  });

  const { data: company } = useQuery<DailyRateCompany>({
    queryKey: sessionKeys.company(companyId),
    enabled: !!companyId,
  });

  const { data: todayRateCheck, isLoading: isCheckingRate } = useQuery<{
    hasRate: boolean;
    latestRate?: DailyExchangeRate;
    today: string;
  }>({
    queryKey: [exchangeRatePaths.checkToday, companyId],
    queryFn: async () => {
      const res = await apiRequest("GET", `${exchangeRatePaths.checkToday}?companyId=${companyId}`);
      return res.json();
    },
    enabled: canEditRate && !!companyId && !!company?.displayCurrency && company.displayCurrency !== "none",
    // The backend is the single source of truth for whether today's rate has been set
    // company-wide.  Always refetch on focus so multi-user saves propagate promptly.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const previousRate = todayRateCheck?.latestRate;
  const previousRateValue =
    previousRate?.rate && companyRateValueSchema.safeParse(String(previousRate.rate)).success
      ? Number(previousRate.rate)
      : null;
  const previousRateDate = previousRate?.effectiveDate ? formatDate(previousRate.effectiveDate) : null;

  // -------------------------------------------------------------------------
  // Decide whether to show the modal.
  //
  // Rules:
  //  1. Backend says rate is already set → mark done in localStorage, close.
  //  2. Rate was already set (or modal already shown) today in THIS browser →
  //     skip (persists across tabs, page reloads, and component remounts).
  //  3. Otherwise → show.
  //
  // We deliberately do NOT auto-open when the modal was manually dismissed
  // without saving — that only suppresses for the remainder of the browser
  // session via the `isOpen` state (the localStorage key is only written on
  // successful save).
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!canEditRate || isCheckingRate || !todayRateCheck || !company || changeMode) return;

    const today = todayRateCheck.today;

    if (todayRateCheck.hasRate) {
      // Backend confirms rate exists — write the localStorage flag so we don't
      // show the modal again for this (company, day) in any tab or after a reload.
      markDoneToday(companyId, today);
      setIsOpen(false);
      return;
    }

    // Already handled in this browser today (rate was saved earlier).
    if (isDoneToday(companyId, today)) return;

    // No rate set yet and not previously dismissed → show.
    if (company.displayCurrency && company.displayCurrency !== "none") {
      if (previousRateValue) {
        form.setValue("rate", String(previousRateValue));
      }
      setIsOpen(true);
    }
  }, [canEditRate, todayRateCheck, isCheckingRate, company, companyId, previousRateValue, form, changeMode]);

  // Any writing user may change today's rate after it is set; the latest save
  // is the company rate for everyone.
  useEffect(() => {
    if (!canEditRate) return;
    const open = () => {
      form.setValue("rate", previousRateValue ? String(previousRateValue) : "");
      setChangeMode(true);
      setIsOpen(true);
    };
    window.addEventListener(OPEN_DAILY_RATE_EDITOR_EVENT, open);
    return () => window.removeEventListener(OPEN_DAILY_RATE_EDITOR_EVENT, open);
  }, [canEditRate, previousRateValue, form]);
  return {
    toast,
    isOpen,
    setIsOpen,
    changeMode,
    setChangeMode,
    form,
    company,
    todayRateCheck,
    previousRateValue,
    previousRateDate,
  };
}
