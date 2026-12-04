/** Report payloads for the opening and closing stock screens. */

interface Balance {
  quantity: number;
  rate: number;
  value: number;
}

const zero: Balance = { quantity: 0, rate: 0, value: 0 };

export const OPENING_SUMMARY = {
  stockGroups: [
    {
      id: 5,
      code: "FAB",
      name: "Fabrics",
      opening: { quantity: 100, rate: 10, value: 1000 },
      closing: { quantity: 80, rate: 12.5, value: 1000 },
      itemCount: 2,
    },
    { id: 6, code: "YRN", name: "Yarn", opening: zero, closing: { quantity: 20, rate: 5, value: 100 }, itemCount: 1 },
  ],
  grandTotal: {
    opening: { quantity: 100, value: 1000 },
    closing: { quantity: 100, value: 1100 },
  },
};

export const OPENING_GROUP_ITEMS = {
  items: [
    {
      id: 11,
      code: "COT",
      name: "Cotton Bale",
      uom: "BL",
      opening: { quantity: 60, rate: 10, value: 600 },
      closing: { quantity: 50, rate: 12, value: 600 },
    },
    {
      id: 12,
      code: "DEN",
      name: "Denim Roll",
      uom: "PCS",
      opening: zero,
      closing: { quantity: 30, rate: 13.5, value: 405 },
    },
  ],
  grandTotal: {
    opening: { quantity: 60, value: 600 },
    closing: { quantity: 80, value: 1005 },
  },
  stockGroup: { id: 5, code: "FAB", name: "Fabrics" },
};

export const COTTON_DEBUG = {
  stockItem: {
    id: 11,
    code: "COT",
    name: "Cotton Bale",
    stockGroupId: 5,
    openingQty: "60",
    openingRate: "10",
    openingValue: "600",
  },
  inventoryRecords: [
    {
      id: 901,
      locationId: 3,
      locationName: "Warehouse",
      locationDeleted: false,
      locationStatus: "Active",
      quantity: 30,
      averageRate: 12,
      totalValue: 360,
      lastUpdated: "2026-11-20T10:00:00Z",
    },
    {
      id: 902,
      locationId: 4,
      locationName: "Annex Shop",
      locationDeleted: false,
      locationStatus: "INACTIVE",
      quantity: 20,
      averageRate: 12,
      totalValue: 240,
      lastUpdated: "2026-11-21T10:00:00Z",
    },
    {
      id: 903,
      locationId: 9,
      locationName: "Old Depot",
      locationDeleted: true,
      locationStatus: "DELETED",
      quantity: 10,
      averageRate: 9,
      totalValue: 90,
      lastUpdated: "2026-01-02T10:00:00Z",
    },
  ],
  totals: {
    recordCount: 3,
    totalQuantity: 60,
    activeRecordCount: 2,
    activeQuantity: 50,
    activeValue: 600,
    totalValue: 690,
    calculatedRate: 11.5,
  },
};

export const CLOSING_SUMMARY = {
  stockGroups: [
    { id: 5, code: "FAB", name: "Fabrics", closing: { quantity: 80, rate: 12.5, value: 1000 }, itemCount: 2 },
    { id: 6, code: "YRN", name: "Yarn", closing: { quantity: 20, rate: 0, value: 0 }, itemCount: 1 },
  ],
  grandTotal: { quantity: 100, rate: 10, value: 1000 },
};

export const CLOSING_GROUP_ITEMS = {
  items: [
    { id: 11, code: "COT", name: "Cotton Bale", closing: { quantity: 50, rate: 12, value: 600 } },
    { id: 12, code: "DEN", name: "Denim Roll", closing: { quantity: 30, rate: 13.5, value: 405 } },
  ],
  totals: { quantity: 80, rate: 12.5625, value: 1005 },
};
