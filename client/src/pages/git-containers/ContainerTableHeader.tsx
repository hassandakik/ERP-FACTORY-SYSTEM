// Extracted from ./ContainerTable.tsx
import React from "react";
import type { TrackingColumnField } from "@shared/trackingColumnHeaders";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ContainerColumnTotals } from "./ContainerTableTotals";
import { EnrichedContainerRow, OtwColId } from "./gitContainerTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog, GitContainersMessage } from "@/i18n/catalog/git-containers";

export interface ContainerTableProps {
  containers: EnrichedContainerRow[];
  colVis: Record<OtwColId, boolean>;
  sessionCompanyId: number | null;
  readOnly?: boolean;
  propertiesMode?: boolean;
  onOpenDrawer: (c: EnrichedContainerRow) => void;
  renderColumnHeader?: (field: TrackingColumnField) => React.ReactNode;
  printRef: React.RefObject<HTMLDivElement | null>;
  /** Totals of the whole list, shown under the last row. */
  totals?: ContainerColumnTotals;
}

export function ContainerTableHeader({
  colVis,
  renderColumnHeader,
}: Pick<ContainerTableProps, "colVis" | "renderColumnHeader">) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <TableHeader className="sticky top-0 z-50 bg-primary">
      <TableRow className="bg-transparent! hover:bg-transparent! border-b border-primary">
        <TableHead className="w-[40px] font-bold h-9 text-white text-center">#</TableHead>
        <TableHead className="w-[110px] font-bold h-9 text-white">
          {renderColumnHeader?.("container") ?? t("git-containers.container")}
        </TableHead>
        {renderSupplierHeader(colVis, renderColumnHeader)}
        {renderCompanyColumns(colVis, renderColumnHeader)} {renderEtaHeader(colVis, renderColumnHeader)}
        {renderFreightColumns(colVis, renderColumnHeader)} {renderTransitColumns(colVis, renderColumnHeader)}
        {colVis.notes && (
          <TableHead className="w-[120px] font-bold h-9 text-white">
            {renderColumnHeader?.("notes") ?? t("git-containers.notes")}
          </TableHead>
        )}
        {colVis.blDocs && (
          <TableHead className="w-[120px] font-bold h-9 text-white">
            {renderColumnHeader?.("blDocs") ?? t("git-containers.blDocs")}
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
      <TableHead className="w-[100px] font-bold h-9 text-white">
        {renderColumnHeader?.("eta") ?? <GitContainersMessage k="git-containers.etaDas" />}
      </TableHead>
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
        {renderColumnHeader?.("supplier") ?? <GitContainersMessage k="git-containers.supplier" />}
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
          {renderColumnHeader?.("docsSent") ?? <GitContainersMessage k="git-containers.docsSent" />}
        </TableHead>
      )}
      {colVis.transporter && (
        <TableHead className="w-[110px] font-bold h-9 text-white">
          {renderColumnHeader?.("transporter") ?? <GitContainersMessage k="git-containers.transporter" />}
        </TableHead>
      )}
      {colVis.transportFee && (
        <TableHead className="w-[90px] font-bold text-end h-9 text-white">
          {renderColumnHeader?.("transportFee") ?? <GitContainersMessage k="git-containers.transFee" />}
        </TableHead>
      )}
      {colVis.agent && (
        <TableHead className="w-[90px] font-bold h-9 text-white">
          {renderColumnHeader?.("agent") ?? <GitContainersMessage k="git-containers.agent" />}
        </TableHead>
      )}
      {colVis.dutyFee && (
        <TableHead className="w-[80px] font-bold text-end h-9 text-white">
          {renderColumnHeader?.("dutyFee") ?? <GitContainersMessage k="git-containers.duty" />}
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
          {renderColumnHeader?.("company") ?? <GitContainersMessage k="git-containers.company" />}
        </TableHead>
      )}
      {colVis.shopName && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("shopName") ?? <GitContainersMessage k="git-containers.shopName" />}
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
          {renderColumnHeader?.("cost") ?? <GitContainersMessage k="git-containers.cost" />}
        </TableHead>
      )}
      {colVis.freight && (
        <TableHead className="w-[70px] font-bold text-center h-9 text-white">
          {renderColumnHeader?.("freight") ?? <GitContainersMessage k="git-containers.freight" />}
        </TableHead>
      )}
      {colVis.truckNo && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("truck") ?? <GitContainersMessage k="git-containers.truck2" />}
        </TableHead>
      )}
      {colVis.location && (
        <TableHead className="w-[110px] font-bold h-9 text-white">
          {renderColumnHeader?.("location") ?? <GitContainersMessage k="git-containers.location" />}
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
          {renderColumnHeader?.("borderDate") ?? <GitContainersMessage k="git-containers.borderDate" />}
        </TableHead>
      )}
      {colVis.maxOffload && (
        <TableHead className="w-[100px] font-bold h-9 text-white">
          {renderColumnHeader?.("maxOffload") ?? <GitContainersMessage k="git-containers.maxOffload" />}
        </TableHead>
      )}
      {colVis.delayed && (
        <TableHead className="w-[70px] font-bold text-center h-9 text-white">
          {renderColumnHeader?.("delayed") ?? <GitContainersMessage k="git-containers.delayed" />}
        </TableHead>
      )}
      {colVis.docs && (
        <TableHead className="w-[50px] font-bold text-center h-9 text-white">
          {renderColumnHeader?.("docs") ?? <GitContainersMessage k="git-containers.docs" />}
        </TableHead>
      )}
    </>
  );
}
