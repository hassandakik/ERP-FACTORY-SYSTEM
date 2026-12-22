/** A read-only explanation, never an authorization token or a promise that a handler succeeds. */
export const simulationMethods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
export type SimulationMethod = (typeof simulationMethods)[number];

export interface CustomAccessSimulation {
  userId: string;
  companyId: number;
  role: string;
  typeName: string | null;
  method: SimulationMethod;
  path: string;
  decision: "denied" | "conditional" | "not_evaluated";
  reason: string;
  ruleIds: readonly string[];
  pendingPolicies: readonly string[];
  missingPermissions: string[];
  assignedLocationId: number | null;
  canDeleteRecords: boolean;
  daybookEditDays: number;
  financialFields?: readonly string[];
  deletionDays?: number | null;
  pages?: {
    erpPageKeys: string[];
    routePaths?: string[];
    hasErpAccess: boolean;
    hasFactoryAccess: boolean;
    factoryPageKeys: string[];
    factoryFullAccess: boolean;
  };
}
