import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { sessionKeys } from "@/lib/queryKeys";
export function renderDateNavigation(view: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { queryFn: async () => ({ language: "en" }), enabled: false, retry: false, gcTime: 0 } },
  });
  client.setQueryData(sessionKeys.userPreferences(), { dateFormat: "MM/DD/YYYY" });
  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <ApplicationLanguageProvider>
          <DateFormatProvider>{children}</DateFormatProvider>
        </ApplicationLanguageProvider>
      </QueryClientProvider>
    );
  }
  return render(view, { wrapper: Providers });
}
