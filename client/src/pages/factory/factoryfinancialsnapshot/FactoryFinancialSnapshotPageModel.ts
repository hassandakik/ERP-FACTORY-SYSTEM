// Extracted from ./FactoryFinancialSnapshot.tsx: state, queries and handlers for FactoryFinancialSnapshot.
import { useLocation } from "wouter";
import { useFactoryFinancialSnapshotModel } from "./useFactoryFinancialSnapshotModel";

export function useFactoryFinancialSnapshotPageModel() {
  const [, navigate] = useLocation();
  return { ...useFactoryFinancialSnapshotModel(), navigate };
}

export type FactoryFinancialSnapshotPageModel = ReturnType<typeof useFactoryFinancialSnapshotPageModel>;
