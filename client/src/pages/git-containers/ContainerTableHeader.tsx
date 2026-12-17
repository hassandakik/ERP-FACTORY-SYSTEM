// Extracted from ./ContainerTable.tsx
import React from "react";
import type { TrackingColumnField } from "@shared/trackingColumnHeaders";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EnrichedContainerRow, OtwColId } from "./gitContainerTypes";

export interface ContainerTableProps {
  containers: EnrichedContainerRow[];
  colVis: Record<OtwColId, boolean>;
  sessionCompanyId: number | null;
  readOnly?: boolean;
  propertiesMode?: boolean;
  onOpenDrawer: (c: EnrichedContainerRow) => void;
  renderColumnHeader?: (field: TrackingColumnField) => React.ReactNode;
  printRef: React.RefObject<HTMLDivElement | null>;
}

export function ContainerTableHeader({
  colVis,
  renderColumnHeader,
}: Pick<ContainerTableProps, "colVis" | "renderColumnHeader">) {
  return (
    <TableHeader className="sticky top-0 z-50 bg-violet-700 dark:bg-card">
      <TableRow className="bg-transparent! hover:bg-transparent! border-b border-violet-500/40 dark:border-violet-400/20">
        <TableHead className="w-[40px] font-bold h-9 text-white text-center">#</TableHead>
        <TableHead className="w-[110px] font-bold h-9 text-white">
          {renderColumnHeader?.("container") ?? "Container #"}
        </TableHead>
        {renderSupplierHeader(colVis, renderColumnHeader)}
        {renderCompanyColumns(colVis, renderColumnHeader)} {renderEtaHeader(colVis, renderColumnHeader)}
        {renderFreightColumns(colVis, renderColumnHeader)} {renderTransitColumns(colVis, renderColumnHeader)}
        {colVis.notes && (
          <TableHead className="w-[120px] font-bold h-9 text-white">
            {renderColumnHeader?.("notes") ?? "Notes"}
          </TableHead>
        )}
        {colVis.blDocs && (
          <TableHead className="w-[120px] font-bold h-9 text-white">
            {renderColumnHeader?.("blDocs") ?? "BL Docs"}
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
  );
}

function renderEtaHeader(
  colVis: Pick<ContainerTableProps, "colVis" | "renderColumnHeader">["colVis"],
  renderColumnHeader: Pick<ContainerTableProps, "colVis" | "renderColumnHeader">["renderColumnHeader"]
) {
  return (
    colVis.eta && (
      <TableHead className="w-[100px] font-bold h-9 text-white">{renderColumnHeader?.("eta") ?? "ETA DAS"}</TableHead>
    )
  );
}

function renderSupplierHeader(
  colVis: ContainerTableProps["colVis"],
  renderColumnHeader: ContainerTableProps["renderColumnHeader"]
) {
  return (
    colVis.supplier && (
      <TableHead className="w-[100px] font-bold h-9 text-white">
        {renderColumnHeader?.("supplier") ?? "Supplier"}
      </TableHead>
    )
  );
}

function renderTransitColumns(
  colVis: ContainerTableProps["colVis"],
  renderColumnHeader: ContainerTableProps["renderColumnHeader"]
) {
  return (
    <>
      {renderBorderColumns(colVis, renderColumnHeader)}
      {colVis.docsSent && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("docsSent") ?? "Docs Sent"}
        </TableHead>
      )}
      {colVis.transporter && (
        <TableHead className="w-[110px] font-bold h-9 text-white">
          {renderColumnHeader?.("transporter") ?? "Transporter"}
        </TableHead>
      )}
      {colVis.transportFee && (
        <TableHead className="w-[90px] font-bold text-end h-9 text-white">
          {renderColumnHeader?.("transportFee") ?? "Trans. Fee"}
        </TableHead>
      )}
      {colVis.agent && (
        <TableHead className="w-[90px] font-bold h-9 text-white">{renderColumnHeader?.("agent") ?? "Agent"}</TableHead>
      )}
      {colVis.dutyFee && (
        <TableHead className="w-[80px] font-bold text-end h-9 text-white">
          {renderColumnHeader?.("dutyFee") ?? "Duty ($)"}
        </TableHead>
      )}
    </>
  );
}
function renderCompanyColumns(
  colVis: ContainerTableProps["colVis"],
  renderColumnHeader: ContainerTableProps["renderColumnHeader"]
) {
  return (
    <>
      {colVis.company && (
        <TableHead className="w-[120px] font-bold h-9 text-white">
          {renderColumnHeader?.("company") ?? "Company"}
        </TableHead>
      )}
      {colVis.shopName && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("shopName") ?? "Shop Name"}
        </TableHead>
      )}
    </>
  );
}
function renderFreightColumns(
  colVis: ContainerTableProps["colVis"],
  renderColumnHeader: ContainerTableProps["renderColumnHeader"]
) {
  return (
    <>
      {colVis.cost && (
        <TableHead className="w-[85px] font-bold text-end h-9 text-white">
          {renderColumnHeader?.("cost") ?? "Cost ($)"}
        </TableHead>
      )}
      {colVis.freight && (
        <TableHead className="w-[70px] font-bold text-center h-9 text-white">
          {renderColumnHeader?.("freight") ?? "Freight"}
        </TableHead>
      )}
      {colVis.truckNo && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("truck") ?? "Truck #"}
        </TableHead>
      )}
      {colVis.location && (
        <TableHead className="w-[110px] font-bold h-9 text-white">
          {renderColumnHeader?.("location") ?? "Location"}
        </TableHead>
      )}
    </>
  );
}
function renderBorderColumns(
  colVis: ContainerTableProps["colVis"],
  renderColumnHeader: ContainerTableProps["renderColumnHeader"]
) {
  return (
    <>
      {" "}
      {colVis.borderDate && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("borderDate") ?? "Border Date"}
        </TableHead>
      )}
      {colVis.maxOffload && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("maxOffload") ?? "Max Offload"}
        </TableHead>
      )}
      {colVis.delayed && (
        <TableHead className="w-[70px] font-bold text-center h-9 text-white">
          {renderColumnHeader?.("delayed") ?? "Delayed"}
        </TableHead>
      )}
      {colVis.docs && (
        <TableHead className="w-[50px] font-bold text-center h-9 text-white">
          {renderColumnHeader?.("docs") ?? "Docs"}
        </TableHead>
      )}
    </>
  );
}
