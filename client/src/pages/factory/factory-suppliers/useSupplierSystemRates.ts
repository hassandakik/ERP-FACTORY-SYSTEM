import { useQueries } from "@tanstack/react-query";
import { factoryApiRequest } from "@/lib/factoryApi";
import { erpEndpoints } from "@/lib/api/erpEndpoints";

// The current company rate is reference information only. Never revalue a posted payment.
export function useSupplierSystemRates(companyId: number | undefined, currencies: string[]) {
  const codes = [...new Set(currencies)].filter((code) => code !== "USD" && /^[A-Z]{3}$/.test(code));
  const results = useQueries({
    queries: codes.map((code) => ({
      queryKey: [erpEndpoints.fxRates, "latest", code, companyId],
      enabled: !!companyId,
      staleTime: 60_000,
      retry: false,
      queryFn: async () => {
        const response = await factoryApiRequest("GET", erpEndpoints.fxRateLatest(code));
        const quote: { saved: boolean; rate: string } = await response.json();
        const rate = Number(quote.rate);
        return quote.saved && Number.isFinite(rate) && rate > 0 ? rate : null;
      },
    })),
  });
  const rates = new Map<string, number>();
  results.forEach(({ data }, index) => {
    if (data) rates.set(codes[index], data);
  });
  return rates;
}
