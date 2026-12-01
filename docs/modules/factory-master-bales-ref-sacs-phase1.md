# Factory master bales and REF SAC — Phase 1

Independent manually entered stock only. A master has an existing Factory product,
location, business date, original kg and an immutable reference. A REF SAC
inherits the parent's product and location, has its own weight, selling price,
currency, reference and creation metadata. Price is not inventory cost. Neither
table writes to ordinary factory bales, mix batches, raw materials, vouchers
or supplier ledgers.

Remaining kg is original kg minus the sum of non-voided child weights.
The parent row is updated as a concurrency gate; there is no stored remaining-kg
cache. A sack void keeps its reference and evidence and restores its allocated kg.
The database rejects nonpositive kg, negative prices, cross-company links and
over-allocation. Identity and weight cannot be edited in place; correction is
void-and-recreate. USD is the default selling currency, not a cost. References
are allocated by dedicated database sequences.

Phase 1 does not expose routes, UI, printing, sale transitions, accounting,
stock reports or offline writes. Before opening user-facing routes, use the
existing company/location permissions and audit pipeline, validate decimal
precision on input, check legacy barcode namespace collisions, and integrate
product merge/deactivation and location deletion behavior. Future POS sale
state must retain consumed kg and prevent voiding a sold sack.

## Release gate

Regenerate the schema catalog using the repository migration runner on a fresh,
disposable PostgreSQL 18 database, and run the existing migration and schema
verification suites plus the REF SAC regression. Never run generation against
production. Do not merge until the generated manifest and CI are verified.
