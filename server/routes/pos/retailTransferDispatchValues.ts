// Extracted from ./registerRetailTransferDispatchRoutes.ts: the pure values a retail transfer dispatch records.
import { MoneyDecimal } from "../../lib/money";
import { defined } from "@shared/defined";

type BookedSackCost = { trackedBookedCost?: string | null; legacyBookedCost?: string | null };

/** The booked sack cost when the stock is tracked, otherwise average cost x quantity to the cent. */
export function dispatchInTransitValue(
  booked: BookedSackCost | null,
  averageCost: ConstructorParameters<typeof MoneyDecimal>[0],
  quantity: number
) {
  return booked
    ? new MoneyDecimal(defined(booked.trackedBookedCost, "tracked booked cost")).plus(
        defined(booked.legacyBookedCost, "legacy booked cost")
      )
    : new MoneyDecimal(averageCost).times(quantity).toDecimalPlaces(2);
}

/** Variant photos first, then the product's. */
export function transferImageUrls(
  variantPhotos: { imageUrls: string[] | null; productImageUrls: string[] | null } | undefined
): string[] {
  return [
    ...(Array.isArray(variantPhotos?.imageUrls) ? variantPhotos.imageUrls : []),
    ...(Array.isArray(variantPhotos?.productImageUrls) ? variantPhotos.productImageUrls : []),
  ];
}
