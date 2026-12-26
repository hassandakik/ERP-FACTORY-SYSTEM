// Extracted from ./CommandPalette.tsx to keep that module under the source-size cap.
import { ArrowLeftRight, Calendar, MapPin, Settings, Ship, ShoppingCart, Tag, Truck } from "lucide-react";
import type { PageEntry } from "./CommandPaletteDESCRIPTIONS";
import { panelsText } from "@/i18n/catalog/panels";

export const posPages: PageEntry[] = [
  {
    get label() {
      return panelsText("panels.pointOfSale");
    },
    get description() {
      return panelsText("panels.cashierCheckout");
    },
    path: "/pos",
    icon: ShoppingCart,
  },
  {
    get label() {
      return panelsText("panels.posDaybook");
    },
    get description() {
      return panelsText("panels.dailyPosLog");
    },
    path: "/pos-daybook",
    icon: Calendar,
  },
  {
    get label() {
      return panelsText("panels.locationInventory");
    },
    get description() {
      return panelsText("panels.stockLevelsByLocation");
    },
    path: "/location-inventory",
    icon: MapPin,
  },
  {
    get label() {
      return panelsText("panels.transferOrders");
    },
    get description() {
      return panelsText("panels.posStockTransferOrders");
    },
    path: "/pos-transfer-orders",
    icon: Truck,
  },
  {
    get label() {
      return panelsText("panels.priceList");
    },
    get description() {
      return panelsText("panels.locationPricing");
    },
    path: "/pos-price-list",
    icon: Tag,
  },
  {
    get label() {
      return panelsText("panels.stockTransfer");
    },
    get description() {
      return panelsText("panels.transferStockBetweenLocations");
    },
    path: "/vouchers?tab=transfer",
    icon: ArrowLeftRight,
  },
  {
    get label() {
      return panelsText("panels.containersOtw");
    },
    get description() {
      return panelsText("panels.onTheWayContainers");
    },
    path: "/pos-containers",
    icon: Ship,
  },
  {
    get label() {
      return panelsText("panels.mySettings");
    },
    get description() {
      return panelsText("panels.personalSettings");
    },
    path: "/my-settings",
    icon: Settings,
  },
];
