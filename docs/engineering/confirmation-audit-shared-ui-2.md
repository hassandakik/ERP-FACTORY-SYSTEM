# Full source sweep — shared-ui

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 1135 source files, 175 marker-bearing files, 576 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `client/src/lib/offlineQueue.ts`

- L21 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `item.id === id ? { ...item, status, failReason: failReason ?? item.failReason } : item`
- L68 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/^(?:password|passwd|pwd|oldPassword|currentPassword|newPassword|confirmPassword|managerPassword|supervisorPassword|adminPassword|passwordHash|authorization|apiKey|apiToken|accessToken|refreshToken|clientSecret|secret|cvv|cardNumber|pin)$/i`

### `client/src/lib/permissionRevalidation.ts`

- L24 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"PERMISSION_REQUIRED",`
- L37 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"PRIVILEGED_MAINTENANCE_PERMISSION_REQUIRED",`

### `client/src/lib/releaseHistory.json`

- L104 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"Repair main's quality checks: move automatic release recovery into the Repository Maintenance workflow with pinned actions, document the IS_PULL_REQUEST setting, fix test type-check errors, record the reviewed Factory raw-material picker c`
- L378 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"Fail closed when an editor dirty checker throws so an unknown edit state cannot bypass the leave confirmation.",`
- L491 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"Show the actual linked-company voucher verification error, including missing finance permissions, instead of a misleading offline message."`
- L1076 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"Remove a dead v2 stock-allocation cache invalidation left over from the V5 allocation migration, and correct the factory-flow doc to note V3 is retained only for offline replay."`

### `client/src/lib/workspace-visit.ts`

- L24 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// A confirmed discard must not resurrect an edited form on browser Forward.`

### `client/src/main.tsx`

- L198 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (typeof reason === "string") {`
- L200 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `} else if (reason && typeof reason === "object") {`
- L217 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason?.name === "ChunkLoadError";`
- L221 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const isCancellation = reason?.name === "AbortError" || reason?.name === "CancelledError";`

