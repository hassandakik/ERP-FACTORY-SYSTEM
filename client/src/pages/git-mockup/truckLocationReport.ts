// Extracted from ./TabTruckLocationModel.tsx: row filtering and the WhatsApp send of the truck/location report.
import type { RefObject } from "react";
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import type { useToast } from "@/hooks/use-toast";
import { groupBySupplier } from "./helpers";
import type { EnrichedContainerApi } from "./types";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { gitMockupText } from "@/i18n/catalog/git-mockup";

export const shopOf = (r: EnrichedContainerApi) => r.shopName ?? r.companyName ?? gitMockupText("git-mockup.unknown");

const naturalOrder = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

const hasTruck = (row: EnrichedContainerApi) => Boolean((row.numberPlate ?? "").trim());

export interface TruckLocationFilters {
  truckView: "with" | "without" | "all";
  statusFilter: string;
  shopFilter: string;
  searchQuery: string;
}

function matchesTruckSearch(row: EnrichedContainerApi, shop: string, search: string): boolean {
  return [
    row.containerNumber,
    row.supplierCode,
    row.numberPlate,
    row.trackingLocation,
    row.agent,
    row.transporter,
    row.status,
    shop,
  ].some((value) =>
    String(value ?? "")
      .toLocaleLowerCase()
      .includes(search)
  );
}

function matchesTruckFilters(row: EnrichedContainerApi, filters: TruckLocationFilters, search: string): boolean {
  const { truckView, statusFilter, shopFilter } = filters;
  if (truckView === "with" && !hasTruck(row)) return false;
  if (truckView === "without" && hasTruck(row)) return false;
  if (statusFilter !== "all" && row.status !== statusFilter) return false;
  const shop = shopOf(row);
  if (shopFilter !== "all" && shop !== shopFilter) return false;
  if (!search) return true;
  return matchesTruckSearch(row, shop, search);
}

/** Truck/no-truck splits, filter options and the visible rows and shops. */
export function truckLocationRows(allContainers: EnrichedContainerApi[], filters: TruckLocationFilters) {
  const withTruck = allContainers.filter((r) => !!(r.numberPlate ?? "").trim());
  const noTruck = allContainers.filter((r) => !(r.numberPlate ?? "").trim());
  const shops = [...new Set(withTruck.map(shopOf))].sort();
  const shopOptions = [...new Set(allContainers.map(shopOf))].sort(naturalOrder);
  const statusOptions = [...new Set(allContainers.map((r) => r.status))].filter(Boolean).sort();
  const search = filters.searchQuery.trim().toLocaleLowerCase();
  const visibleRows = allContainers.filter((row) => matchesTruckFilters(row, filters, search));
  const visibleShops = [...new Set(visibleRows.map(shopOf))].sort(naturalOrder);
  const activeFilterCount = Number(filters.statusFilter !== "all") + Number(filters.shopFilter !== "all");
  return { withTruck, noTruck, shops, shopOptions, statusOptions, visibleRows, visibleShops, activeFilterCount };
}

/** Preserve natural shop / supplier grouping and the row sort within each group on both layouts. */
export function groupTruckRows(rows: readonly EnrichedContainerApi[]) {
  const byShop = new Map<string, EnrichedContainerApi[]>();
  for (const row of rows) {
    const shop = shopOf(row);
    const existing = byShop.get(shop);
    if (existing) existing.push(row);
    else byShop.set(shop, [row]);
  }
  return [...byShop.entries()]
    .sort(([left], [right]) => naturalOrder(left, right))
    .map(([shop, shopRows]) => ({ shop, count: shopRows.length, supplierGroups: groupBySupplier(shopRows) }));
}

// The API has a 2 MB JSON body limit. Base64 expands binary data by ~33%,
// so enforce the actual serialized request size instead of estimating only
// the decoded JPEG size. Keep headroom for middleware/proxy overhead.
const MAX_JSON_BYTES = 1.55 * 1024 * 1024;
const dimensionScales = [1, 0.86, 0.72, 0.6, 0.5];
const qualities = [0.78, 0.64, 0.52, 0.42, 0.34];

function scaledCanvas(sourceCanvas: HTMLCanvasElement, scale: number): HTMLCanvasElement | null {
  const candidateCanvas = document.createElement("canvas");
  candidateCanvas.width = Math.max(1, Math.round(sourceCanvas.width * scale));
  candidateCanvas.height = Math.max(1, Math.round(sourceCanvas.height * scale));
  const context = candidateCanvas.getContext("2d");
  if (!context) return null;
  context.drawImage(sourceCanvas, 0, 0, candidateCanvas.width, candidateCanvas.height);
  return candidateCanvas;
}

function jpegWithinLimit(candidateCanvas: HTMLCanvasElement, fileName: string): string {
  for (const quality of qualities) {
    const candidate = candidateCanvas.toDataURL("image/jpeg", quality);
    const payloadBytes = new TextEncoder().encode(JSON.stringify({ imageBase64: candidate, fileName })).byteLength;
    if (payloadBytes <= MAX_JSON_BYTES) return candidate;
  }
  return "";
}

/** The largest, best-quality JPEG whose JSON request fits the limit; "" when none does. */
function encodeReportImage(sourceCanvas: HTMLCanvasElement, fileName: string): string {
  for (const scale of dimensionScales) {
    const candidateCanvas = scale !== 1 ? scaledCanvas(sourceCanvas, scale) : sourceCanvas;
    if (!candidateCanvas) continue;
    const imageBase64 = jpegWithinLimit(candidateCanvas, fileName);
    if (imageBase64) return imageBase64;
  }
  return "";
}

function whatsAppSendErrorMessage(apiErr: unknown): string {
  return getErrorDetails(apiErr).status === 413 ||
    String(getErrorDetails(apiErr).optionalMessage).toLowerCase().includes("too large")
    ? gitMockupText("git-mockup.reportTooLarge")
    : (getErrorDetails(apiErr).optionalMessage ?? gitMockupText("git-mockup.failedToSend"));
}

async function captureReport(el: HTMLDivElement) {
  const html2canvas = (await import("html2canvas")).default;
  return html2canvas(el, {
    scale: 1,
    useCORS: true,
    allowTaint: true,
    backgroundColor: "#f8fafc",
    logging: false,
    width: el.scrollWidth,
    height: el.scrollHeight,
    windowWidth: el.scrollWidth,
    windowHeight: el.scrollHeight,
  });
}

export async function sendTruckReportToWhatsApp(
  printRef: RefObject<HTMLDivElement | null>,
  toast: ReturnType<typeof useToast>["toast"],
  setWaSending: (sending: boolean) => void
) {
  if (!printRef.current) return;
  setWaSending(true);
  try {
    const sourceCanvas = await captureReport(printRef.current);

    const today = getAppDate();
    const fileName = `TruckLocation_${today}.jpg`;
    const imageBase64 = encodeReportImage(sourceCanvas, fileName);

    if (!imageBase64) {
      toast({
        title: gitMockupText("git-mockup.failedToSend"),
        description: gitMockupText("git-mockup.theTrackingReportIs"),
        variant: "destructive",
      });
      return;
    }

    try {
      await apiRequest("POST", "/api/git/send-containers-whatsapp", {
        imageBase64,
        fileName,
      });
    } catch (apiErr) {
      toast({
        title: gitMockupText("git-mockup.failedToSend"),
        description: whatsAppSendErrorMessage(apiErr),
        variant: "destructive",
      });
      return;
    }

    toast({
      title: gitMockupText("git-mockup.sent"),
      description: gitMockupText("git-mockup.truckLocationReportSent"),
    });
  } catch (err) {
    toast({
      title: gitMockupText("git-mockup.failedToSend"),
      description: getErrorDetails(err).message,
      variant: "destructive",
    });
  } finally {
    setWaSending(false);
  }
}
