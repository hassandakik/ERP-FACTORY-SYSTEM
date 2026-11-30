# Factory master bale / REF SAC — Phase 4 labels

Open a master bale, then **REF SACs → Print REF SAC labels**.
Individual rows have a Print label action and a selection checkbox. Select
available rows across paginated history, print all available sacks under the
master, or print the most recent generation receipt. Reprints use the exact
stored REF SAC identity and never create or move stock.

The dedicated label carries company, REF SAC heading, product, article,
actual kilograms, one Code 128 barcode, human-readable REF SAC reference and
parent master reference. Selling price is opt-in and is hidden by default.
Sticker paper uses the existing Factory 3 × 1.97-inch size (203 dpi Zebra:
609 × 400 dots); A4 arranges ten identical labels per sheet. The preview
contains up to three examples while printing the whole prepared job. Browser
printing uses the existing popup helper with its automatic printing disabled,
then verifies that every embedded server-generated SVG has decoded before
opening the print dialog (a missing/failed/timed-out barcode blocks the job); the existing configured Zebra/QZ Tray connection can send a
dedicated ZPL sticker batch. Browser print is recommended for non-Latin
catalog names because the Zebra resident font may not support them.

The scoped preparation API uses the same master lock as allocation and
voiding, re-reads the current rows, refuses missing/voided/cross-master
selections, checks exact uppercase/lowercase conflicts against existing
ordinary bale/production/pending/preprinted barcode tables, renders with
the existing Code 128 renderer and records an audited **prepared** job.
A preview is a snapshot; prepare a fresh job after outside stock changes.
Printer completion is not represented as a database event. A browser print
dialog or successful QZ dispatch does not prove physical labels printed.
Jobs are bounded to 500 labels; larger masters can be printed in selected
groups across pages. No database migration is added by Phase 4.

Before enabling POS in Phase 5, reserve the REF SAC prefix from ordinary
barcode creation, repeat normalized ambiguity checks in lookup, and add sold
state to label eligibility and price/void guards. Hardware, real browser
pagination and scanner decoding must be verified; the prior schema manifest
and CI gates remain outstanding. Do not merge or deploy the draft until
all release checks pass.
