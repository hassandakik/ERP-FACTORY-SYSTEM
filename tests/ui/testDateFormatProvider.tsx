import { useState, type ReactNode } from "react";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { providersWrapper } from "./helpers";

/** The application's own language and date-format providers, with month-first dates (the default) saved as the preference. */
export function TestDateFormatProvider({ children }: { children: ReactNode }) {
  const [Providers] = useState(() => providersWrapper([[["/api/user-preferences"], { dateFormat: "MM/DD/YYYY" }]]));
  return (
    <Providers>
      <DateFormatProvider>{children}</DateFormatProvider>
    </Providers>
  );
}
