/**
 * Factory containers that are bought but not yet in stock ("on the way", OTW).
 * An ARRIVED container still counts: it is at the port or the gate, not offloaded.
 */
export const FACTORY_CONTAINERS_ON_THE_WAY: ReadonlySet<string> = new Set(["PENDING", "IN_TRANSIT", "ARRIVED"]);
