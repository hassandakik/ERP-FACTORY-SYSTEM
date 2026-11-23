// Extracted from ./ContainerTable.tsx
import React from "react";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EnrichedContainerRow, OtwColId } from "./gitContainerTypes";

export interface ContainerTableProps {
  containers: EnrichedContainerRow[];
  colVis: Record<OtwColId, boolean>;
  sessionCompanyId: number | null;
  readOnly?: boolean;
  propertiesMode?: boolean;
  onOpenDrawer: (c: EnrichedContainerRow) => void;
  printRef: React.RefObject<HTMLDivElement | null>;
}

export function ContainerTableSection1({ colVis }: { colVis: ContainerTableProps["colVis"] }) {
  return (
    <TableHeader className="sticky top-0 z-50 bg-violet-700 dark:bg-[#32205c]">
      <TableRow className="bg-transparent! hover:bg-transparent! border-b border-violet-500/40 dark:border-violet-400/20">
        <TableHead className="w-[40px] font-bold h-9 text-white text-center">#</TableHead>
        <TableHead className="w-[110px] font-bold h-9 text-white">Container #</TableHead>
        {colVis.supplier && <TableHead className="w-[100px] font-bold h-9 text-white">Supplier</TableHead>}
        {colVis.company && <TableHead className="w-[120px] font-bold h-9 text-white">Company</TableHead>}
        {colVis.shopName && <TableHead className="w-[100px] font-bold h-9 text-white">Shop Name</TableHead>}
        {colVis.eta && <TableHead className="w-[100px] font-bold h-9 text-white">ETA DAS</TableHead>}
        {colVis.cost && <TableHead className="w-[85px] font-bold text-right h-9 text-white">Cost ($)</TableHead>}
        {colVis.freight && <TableHead className="w-[70px] font-bold text-center h-9 text-white">Freight</TableHead>}
        {colVis.truckNo && <TableHead className="w-[100px] font-bold h-9 text-white">Truck #</TableHead>}
        {colVis.location && <TableHead className="w-[110px] font-bold h-9 text-white">Location</TableHead>}
        {colVis.borderDate && <TableHead className="w-[100px] font-bold h-9 text-white">Border Date</TableHead>}
        {colVis.maxOffload && <TableHead className="w-[100px] font-bold h-9 text-white">Max Offload</TableHead>}
        {colVis.delayed && <TableHead className="w-[70px] font-bold text-center h-9 text-white">Delayed</TableHead>}
        {colVis.docs && <TableHead className="w-[50px] font-bold text-center h-9 text-white">Docs</TableHead>}
        {colVis.docsSent && <TableHead className="w-[100px] font-bold h-9 text-white">Docs Sent</TableHead>}
        {colVis.transporter && <TableHead className="w-[110px] font-bold h-9 text-white">Transporter</TableHead>}
        {colVis.transportFee && (
          <TableHead className="w-[90px] font-bold text-right h-9 text-white">Trans. Fee</TableHead>
        )}
        {colVis.agent && <TableHead className="w-[90px] font-bold h-9 text-white">Agent</TableHead>}
        {colVis.dutyFee && <TableHead className="w-[80px] font-bold text-right h-9 text-white">Duty ($)</TableHead>}
        {colVis.notes && <TableHead className="w-[120px] font-bold h-9 text-white">Notes</TableHead>}
        {colVis.blDocs && <TableHead className="w-[120px] font-bold h-9 text-white">BL Docs</TableHead>}
      </TableRow>
    </TableHeader>
  );
}
