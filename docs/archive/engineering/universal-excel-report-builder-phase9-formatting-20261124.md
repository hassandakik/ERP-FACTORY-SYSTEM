# Universal Excel Report Builder — Phase 9 formatting engine

Date: 2026-11-24. Feature branch only. No private workbook, figures or mappings committed.

Formatting configuration extends the existing versioned worksheet definition. Imported formatting uses explicit source sheet and section style samples for label/header/repeating detail/empty/footer rows, with reviewed omission acknowledgement. Native templates can use custom overrides and typed conditional rules. The stylesheet registry preserves original style IDs and appends bounded, deduplicated variants; original theme and styles are not translated through a lossy visual model. Rule predicates are safe typed comparisons evaluated at generation time (not arbitrary Excel expressions, macros or live recalculating conditional formulas). Rule ordering is first matching rule per detail cell, after static overrides. Phase 9 integration and tests are continued in the next commit.

No full CI or runtime certification; final handover will cover type/lint, rendering, import fixture compatibility and security.
