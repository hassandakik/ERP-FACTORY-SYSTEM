/** Agent duty replies as GET /api/git/agent-duty-summary builds them. */
import type { AgentDutySummary, ApiAllocatedRow, ApiPreviewRow, EnrichedContainerApi } from "@/pages/git-mockup/types";

const place = { numberPlate: "T100ABC", borderDate: "2026-03-02", transporter: "Simba", location: "Kasumbalesa" };

export const allocated = (id: number, fields: Partial<ApiAllocatedRow> = {}): ApiAllocatedRow => ({
  id,
  containerNumber: `CONT${id}`,
  companyId: 1,
  ...place,
  offloadDate: "2026-03-01",
  dutyFee: 1000,
  status: "Offloaded",
  clearedAmount: 0,
  remainingAmount: 1000,
  allocationStatus: "Open",
  supplierName: "Fripes SA",
  supplierCode: "FRI",
  ...fields,
});

export const transit = (id: number, fields: Partial<ApiPreviewRow> = {}): ApiPreviewRow => ({
  id,
  containerNumber: `CONT${id}`,
  companyId: 1,
  ...place,
  dutyFee: 500,
  status: "In Transit",
  supplierName: "Fripes SA",
  supplierCode: "FRI",
  ...fields,
});

export const agent = (agentName: string, fields: Partial<AgentDutySummary> = {}): AgentDutySummary => ({
  agentName,
  ledgerAccountId: 40,
  ledgerAccountName: agentName,
  matchConfidence: "exact",
  ledgerBalance: 2500,
  containerDutyTotal: 4000,
  offloadedDutyTotal: 3000,
  clearedByPayments: 0,
  openBalance: 3000,
  warnings: [],
  clearedRows: [],
  partialRows: [],
  openRows: [],
  activePreviewRows: [],
  ...fields,
});

export const single = (agents: AgentDutySummary[], companyId = 1) => ({
  asOf: "2026-03-05",
  mode: "single",
  companyId,
  companyName: "Company One",
  agents,
});

export const container = (id: number, fields: Partial<EnrichedContainerApi> = {}): EnrichedContainerApi => ({
  id,
  companyId: 1,
  companyName: "Company One",
  containerNumber: `CONT${id}`,
  supplierId: 5,
  supplierName: "Fripes SA",
  supplierCode: "FRI",
  status: "In Transit",
  importDate: "2026-02-01",
  grandTotal: "10000.50",
  itemName: null,
  shopName: "Shop 1",
  eta: "2026-03-20",
  etaSource: null,
  transporter: "Simba",
  transportFee: "300",
  numberPlate: "T100ABC",
  trackingLocation: "Kasumbalesa",
  borderDate: "2026-03-02",
  offloadDate: null,
  agent: "NAHLI",
  dutyFee: "1200",
  docReceived: true,
  trackingDescription: null,
  docsSentDate: null,
  freightStatus: null,
  trackingLink: null,
  maxOffloadDate: null,
  daysDelayed: null,
  docsReadyNotSent: false,
  isOverdue: false,
  ...fields,
});

export const report = (containers: EnrichedContainerApi[], fields: Record<string, unknown> = {}) => ({
  asOf: "2026-03-05",
  mode: "single",
  companyId: 1,
  companyName: "Company One",
  total: containers.length,
  containers,
  ...fields,
});
