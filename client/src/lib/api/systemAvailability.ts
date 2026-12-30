import { useQuery } from "@tanstack/react-query";
import { SYSTEM_AVAILABILITY_PATH, type SystemAvailability } from "@shared/systemAvailability";

export const systemAvailabilityQueryKey = [SYSTEM_AVAILABILITY_PATH] as const;

export function useSystemAvailability() {
  return useQuery<SystemAvailability>({
    queryKey: systemAvailabilityQueryKey,
    staleTime: 0,
    refetchInterval: 3_000,
    refetchOnWindowFocus: "always",
    refetchOnMount: "always",
    retry: false,
  });
}
