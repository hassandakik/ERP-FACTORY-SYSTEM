import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { useCompany } from "@/contexts/CompanyContext";

export interface Location {
  id: number;
  code: string;
  name: string;
  city: string | null;
  state: string | null;
  country: string | null;
  whatsappGroupChatId?: string | null;
  whatsappGroupName?: string | null;
  whatsappStockReportsEnabled?: boolean;
}

interface LocationContextType {
  selectedLocation: Location | null;
  setSelectedLocation: (location: Location | null) => void;
}

/** Exported so tests can mount a page under a fixed location. */
export const LocationContext = createContext<LocationContextType | undefined>(undefined);

function LocationProviderInner({ children }: { children: ReactNode }) {
  const [selectedLocation, setSelectedLocation] = useState<Location | null>(null);
  const { selectedCompany } = useCompany();

  useEffect(() => {
    setSelectedLocation(null);
  }, [selectedCompany?.id]);

  const value = useMemo(() => ({ selectedLocation, setSelectedLocation }), [selectedLocation]);
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function LocationProvider({ children }: { children: ReactNode }) {
  return <LocationProviderInner>{children}</LocationProviderInner>;
}

export function useLocation() {
  const context = useContext(LocationContext);
  if (context === undefined) {
    throw new Error("useLocation must be used within a LocationProvider");
  }
  return context;
}
