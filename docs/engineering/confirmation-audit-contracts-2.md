# Full source sweep — contracts

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 966 source files, 190 marker-bearing files, 582 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `shared/schema/factory/suppliers-containers.ts`

- L64 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// confirmed rate must remain valid. USD rows are trivially resolved; non-USD`
- L69 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fxRateConfirmed: boolean("fx_rate_confirmed").notNull().default(false),`
- L87 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `freightFxRateConfirmed: boolean("freight_fx_rate_confirmed").notNull().default(false),`
- L104 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `commissionFxRateConfirmed: boolean("commission_fx_rate_confirmed").notNull().default(false),`
- L168 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fxRateConfirmed: z.boolean().optional(),`
- L177 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`
- L188 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `commissionNotes: z.string().optional().nullable(),`
- L191 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `dutyStatus: z.enum(["NONE", "PENDING", "CONFIRMED"]).optional(),`
- L192 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `dutyNotes: z.string().optional().nullable(),`
- L215 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fxRateConfirmed: boolean("fx_rate_confirmed").notNull().default(false),`
- L265 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fxRateConfirmed: boolean("fx_rate_confirmed").notNull().default(false),`

### `shared/schema/factory/workers-payroll.ts`

- L131 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`
- L213 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`
- L257 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`
- L293 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional().nullable(),`

### `shared/schema/intercompanyRelationshipPolicies.ts`

- L101 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `chargesConfirmed: boolean("charges_confirmed").notNull().default(false),`
- L170 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `evidence: jsonb("evidence").notNull().default({}),`
- L255 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `evidence: jsonb("evidence").notNull().default({}),`

### `shared/schema/intercompanyTrading.ts`

- L188 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `status: varchar("status", { length: 12 }).notNull().default("confirmed"),`

### `shared/schema/pos.ts`

- L50 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L55 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type DraftPosSaleWrite = Omit<InsertDraftPosSale, "paymentAccountType" | "paymentAccountId" | "notes"> & {`
- L140 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `shared/schema/retailPos.ts`

- L276 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type RetailCashReasonAccount = typeof retailCashReasonAccounts.$inferSelect;`

### `shared/schema/retailStockCount.ts`

- L25 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* cannot corrupt the reconciliation (the snapshot explains the variance, the movement`

### `shared/schema/runtime/agents.ts`

- L129 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: text().default("").notNull(),`

### `shared/schema/runtime/factoryRuntimeAuditTables.ts`

- L76 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* keys to bale or customer order, so cleanup cannot destroy this evidence.`

### `shared/schema/runtime/fxAgentWallets.ts`

- L38 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmedNativeUsd: boolean("confirmed_native_usd").default(false).notNull(),`

### `shared/schema/runtime/sp.ts`

- L107 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidenceType: varchar("evidence_type", { length: 80 }).notNull(),`
- L115 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `index("sp_production_evidence_cutover_idx").using("btree", table.companyId, table.cutoverId, table.evidenceType),`
- L119 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `table.evidenceType`

### `shared/schema/supplierCompanyScope.ts`

- L61 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `legalName: z.string().trim().min(1, "Legal name is required"),`

### `shared/schema/users.ts`

- L40 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type UserNote = typeof userNotes.$inferSelect;`
- L144 P6 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `showNotesPanel: boolean("show_notes_panel").notNull().default(true),`

### `shared/sheetsSacksLogHeaders.ts`

- L11 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const sheetsSacksLogHeaderFields = ["item", "type", "action", "packs", "pieces", "notes"] as const;`

### `shared/spContainerExcelImport.ts`

- L174 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (poNumbers.length > 0) noteParts.push(\`PO ${poNumbers.join(", ")}\`);`

### `shared/stockTransferHeaders.ts`

- L33 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: (r) => r.notes?.trim() || null,`

### `shared/universal-excel/columnsTypes.ts`

- L14 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Extra column visibility requirement. Not an authorization substitute. */`

### `shared/universal-excel/reportSchemas.ts`

- L184 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ key: "notes", header: "Notes", type: "text", width: 35 },`

### `shared/userAccessOverrides.ts`

- L57 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type UserOverrideIneligibleReason = "system_role" | "pos_role" | "unknown_role";`
- L67 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return userOverrideIneligibleReason(role) === null;`

### `shared/voucherNoteItems.ts`

- L12 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function showVoucherNoteItems(companyCode: string | undefined, voucherType: string) {`
- L13 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return voucherType === "Credit Note" || (companyCode === "JNAH" && voucherType === "Debit Note");`

### `shared/voucherPathIdentityPolicy.ts`

- L25 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (verb === "POST" && path === "/api/credit-notes") return true;`

