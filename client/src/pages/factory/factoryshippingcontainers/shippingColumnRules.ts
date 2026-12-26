import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { DisplayRow, ShippingRow, AvailRow } from "./types";
import type { ScheduledRow } from "./components/ScheduledContainersTableModel";
import { statusLabel } from "./utils";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

const day = (v: string | null | undefined) => v?.slice(0, 10) || null;
const text = (v: string | null | undefined) => v || null;
export const shippingFilterFields = [
  "orderDate",
  "invoiceNumber",
  "clientName",
  "status",
  "containerNumber",
  "destination",
  "eta",
  "arrived",
  "finalized",
  "shippingCo",
  "documents",
  "ciNumber",
  "note",
  "anything",
] as const;
type ShippingField = (typeof shippingFilterFields)[number];
export function shippingColumns(visible: (field: ShippingField) => boolean) {
  return defineLoadedTableColumns<DisplayRow, ShippingField>(
    shippingFilterFields.filter(visible),
    {
      orderDate: factoryLoadingText("factory-loading.orderDate"),
      invoiceNumber: factoryLoadingText("factory-loading.invoice2"),
      clientName: factoryLoadingText("factory-loading.client"),
      status: factoryLoadingText("factory-loading.status"),
      containerNumber: factoryLoadingText("factory-loading.container3"),
      destination: factoryLoadingText("factory-loading.destination"),
      eta: "ETA",
      arrived: factoryLoadingText("factory-loading.arrived"),
      finalized: factoryLoadingText("factory-loading.finalized"),
      shippingCo: factoryLoadingText("factory-loading.shippingCo"),
      documents: factoryLoadingText("factory-loading.documents2"),
      ciNumber: factoryLoadingText("factory-loading.ciNo"),
      note: factoryLoadingText("factory-loading.note"),
      anything: factoryLoadingText("factory-loading.anything"),
    },
    {
      orderDate: "date",
      invoiceNumber: "text",
      clientName: "text",
      status: "text",
      containerNumber: "text",
      destination: "text",
      eta: "date",
      arrived: "date",
      finalized: "date",
      shippingCo: "text",
      documents: "number",
      ciNumber: "text",
      note: "text",
      anything: "text",
    },
    {
      orderDate: (r) => day(r.orderDate),
      invoiceNumber: (r) => text(r.invoiceNumber),
      clientName: (r) => text(r.clientName),
      status: (r) => statusLabel(r.status),
      containerNumber: (r) => text(r.containerNumber),
      destination: (r) => text(r.destination),
      eta: (r) => day(r._trackedEta || r.eta),
      arrived: (r) => day(r.containerArrivedDate),
      finalized: (r) => day(r.finalizedDate),
      shippingCo: (r) => text(r.shippingCompany),
      documents: (r) => String(r.documentCount),
      ciNumber: (r) => text(r.ciNumber),
      note: (r) => text(r.note),
      anything: (r) => text(r.anything),
    }
  );
}
export const completedShippingColumns = defineLoadedTableColumns(
  ["invoice", "client", "container", "destination", "doneDate", "waSent"] as const,
  labelSet(
    {
      invoice: "factory-loading.invoice2",
      client: "factory-loading.client",
      container: "factory-loading.container3",
      destination: "factory-loading.destination",
      doneDate: "factory-loading.doneDate",
      waSent: "factory-loading.waSent",
    },
    factoryLoadingText
  ),
  { invoice: "text", client: "text", container: "text", destination: "text", doneDate: "date", waSent: "date" },
  {
    invoice: (r: ShippingRow) => text(r.invoiceNumber),
    client: (r: ShippingRow) => text(r.clientName),
    container: (r: ShippingRow) => text(r.containerNumber),
    destination: (r: ShippingRow) => text(r.destination),
    doneDate: (r: ShippingRow) => day(r.doneAt),
    waSent: (r: ShippingRow) => day(r.whatsappSentAt),
  }
);
export const scheduledColumns = defineLoadedTableColumns(
  ["date", "company", "count", "note", "details"] as const,
  labelSet(
    {
      date: "factory-loading.date",
      company: "factory-loading.shippingCompany",
      count: "factory-loading.scheduledContainers",
      note: "factory-loading.note",
      details: "factory-loading.details",
    },
    factoryLoadingText
  ),
  { date: "date", company: "text", count: "number", note: "text", details: "text" },
  {
    date: (r: ScheduledRow) => day(r.date),
    company: (r: ScheduledRow) => text(r.shippingCompany),
    count: (r: ScheduledRow) => String(r.scheduledContainers),
    note: (r: ScheduledRow) => text(r.note),
    details: (r: ScheduledRow) => text(r.details),
  }
);
export const availabilityColumns = defineLoadedTableColumns(
  ["date", "company", "count", "note", "details"] as const,
  labelSet(
    {
      date: "factory-loading.date",
      company: "factory-loading.shippingCompany",
      count: "factory-loading.availableContainers",
      note: "factory-loading.note",
      details: "factory-loading.details",
    },
    factoryLoadingText
  ),
  { date: "date", company: "text", count: "number", note: "text", details: "text" },
  {
    date: (r: AvailRow) => day(r.date),
    company: (r: AvailRow) => text(r.shippingCompany),
    count: (r: AvailRow) => String(r.availableContainers),
    note: (r: AvailRow) => text(r.note),
    details: (r: AvailRow) => text(r.details),
  }
);
export const archivedAvailabilityColumns = defineLoadedTableColumns(
  ["date", "company", "count", "note", "details", "archived"] as const,
  labelSet(
    {
      date: "factory-loading.date",
      company: "factory-loading.shippingCompany",
      count: "factory-loading.availableContainers",
      note: "factory-loading.note",
      details: "factory-loading.details",
      archived: "factory-loading.archivedDate",
    },
    factoryLoadingText
  ),
  { ...availabilityColumns.kinds, archived: "date" },
  { ...availabilityColumns.values, archived: (r: AvailRow) => day(r.archivedAt) }
);
