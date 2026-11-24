# Universal Excel Report Builder — Phase 11 account selector

Date: 2026-11-24. Feature branch only. No production changes or private company mappings committed.

Mixed-kind account selections use the full company/kind/account identity and are stored directly in template definitions. Existing single-kind bindings remain compatible. Source requests validate unique IDs and exact company scope, batch through the canonical accounting engine, and preserve mixed-kind identity in snapshot provenance and formula references. A numeric ID shared by two account types is not itself a duplicate; ambiguous formula record references fail. Canonical customer-linked ledger aliases are rejected as independent selections. No new financial aggregation or FX algorithm in this phase. Saved groups are intended as reusable selection presets; existing published template versions retain their explicit copied selections. Group service and regression coverage follow within this phase.
