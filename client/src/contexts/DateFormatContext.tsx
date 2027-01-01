import { createContext, useCallback, useContext, useMemo, useState, ReactNode } from "react";
import { sessionKeys } from "@/lib/queryKeys";
import { useQuery } from "@tanstack/react-query";
import { formatDate, formatShortDate, formatTime } from "@/lib/format/dates";
import { setFormatSettings } from "@/lib/format/formatSettings";
import { apiRequest } from "@/lib/queryClient";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

type DateFormatType = "MM/DD/YYYY" | "DD/MM/YYYY";

interface DateFormatContextType {
  dateFormat: DateFormatType;
  setDateFormat: (format: DateFormatType) => void;
  formatDisplayDate: (date: Date | string) => string;
  formatShortDate: (date: Date | string) => string;
  formatDisplayTime: (date: Date | string) => string;
  formatDisplayDateTime: (date: Date | string) => string;
  isLoading: boolean;
  isPending: boolean;
}

const DateFormatContext = createContext<DateFormatContextType | undefined>(undefined);

export function DateFormatProvider({ children }: { children: ReactNode }) {
  const { data: preferences, isLoading } = useQuery<{ dateFormat: DateFormatType }>({
    queryKey: sessionKeys.userPreferences(),
  });

  // Taken during render, not in an effect: screens that do not subscribe to this context
  // draw their dates once, and must already see the saved format.
  const [localFormat, setLocalFormat] = useState<DateFormatType>(preferences?.dateFormat ?? "MM/DD/YYYY");
  const [appliedPreferences, setAppliedPreferences] = useState(preferences);
  if (preferences !== appliedPreferences) {
    setAppliedPreferences(preferences);
    if (preferences?.dateFormat) setLocalFormat(preferences.dateFormat);
  }

  const updateMutation = useSaveAction({
    mutationFn: async (newFormat: DateFormatType) => {
      return apiRequest("PUT", "/api/user-preferences", { dateFormat: newFormat });
    },
    invalidate: [sessionKeys.userPreferences()],
    errorTitle: shownOnScreen,
  });

  // Date formatters used outside React follow the same preference.
  setFormatSettings({ dateFormat: localFormat });

  const { mutate: savePreference, isPending } = updateMutation;
  const setDateFormat = useCallback(
    (format: DateFormatType) => {
      setLocalFormat(format);
      savePreference(format);
    },
    [savePreference]
  );

  // The formatters only depend on the chosen format, so consumers (74 files,
  // often whole tables) re-render only when it, or the loading flags, change.
  const value = useMemo<DateFormatContextType>(() => {
    const formatDisplayDate = (date: Date | string): string => formatDate(date, { dateFormat: localFormat });

    const formatShortDateValue = (date: Date | string): string => formatShortDate(date, { dateFormat: localFormat });

    // Timestamps parse as instants (no calendar-day rule); the clock follows the interface language.
    const formatDisplayTime = (date: Date | string): string =>
      formatTime(typeof date === "string" ? new Date(date) : date);

    const formatDisplayDateTime = (date: Date | string): string => {
      return `${formatDisplayDate(date)}, ${formatDisplayTime(date)}`;
    };

    return {
      dateFormat: localFormat,
      setDateFormat,
      formatDisplayDate,
      formatShortDate: formatShortDateValue,
      formatDisplayTime,
      formatDisplayDateTime,
      isLoading,
      isPending,
    };
  }, [localFormat, setDateFormat, isLoading, isPending]);

  return <DateFormatContext.Provider value={value}>{children}</DateFormatContext.Provider>;
}

/** The date-format context, or undefined outside its provider (embedded widgets, isolated tests). */
export function useOptionalDateFormat() {
  return useContext(DateFormatContext);
}

export function useDateFormat() {
  const context = useContext(DateFormatContext);
  if (context === undefined) {
    throw new Error("useDateFormat must be used within a DateFormatProvider");
  }
  return context;
}
