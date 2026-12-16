// Extracted from ./retailReporting.ts
// A shared barcode can span receipts with different costs. Checkout and returns
// record the booked value of the actual pieces on their own movements.
export const movementCogsSql = `CASE
  WHEN m.movement_type = 'return' AND (m.metadata->>'restocked')::boolean = false THEN 0
  WHEN m.movement_type = 'sale' AND m.metadata ? 'sackAllocation'
    THEN (m.metadata->'sackAllocation'->>'bookedCost')::numeric
  WHEN m.movement_type IN ('return','cancellation') AND m.metadata ? 'sackReturnAllocation'
    THEN -(m.metadata->'sackReturnAllocation'->>'bookedCost')::numeric
  ELSE -m.quantity_delta * si.unit_cost
END`;
