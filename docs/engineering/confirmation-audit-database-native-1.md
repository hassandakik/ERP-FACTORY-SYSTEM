# Full source sweep — database-native

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 206 source files, 45 marker-bearing files, 288 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `desktop/main.js`

- L114 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `ipcMain.handle('offline-pc:connect', (event, { username, password } = {}) => {`
- L116 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) return { ok: false };`
- L117 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!localMode.connect(username, password)) return { ok: false };`

### `desktop/offline/connect.js`

- L8 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const password = document.getElementById('password');`
- L9 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const outcome = await window.offlinePc.connect(username, password.value);`
- L10 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `password.value = '';`
- L13 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `: 'Sign-in refused. Check the username and password and that the internet is up.';`

### `desktop/offline/connectPreload.js`

- L4 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `connect: (username, password) => ipcRenderer.invoke('offline-pc:connect', { username, password }),`

### `desktop/offline/localMode.js`

- L12 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// Secrets (database password, session secret, cloud cookie) are stored with the`
- L81 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `async function startDatabase(password) {`
- L89 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `password,`
- L104 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return \`postgresql://postgres:${encodeURIComponent(password)}@127.0.0.1:${config.databasePort}/erp_pc\`;`
- L182 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const databaseUrl = await startDatabase(secret('database-password'));`
- L185 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `connect(username, password) {`
- L187 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `agent.stdin.write(\`${JSON.stringify({ cmd: 'login', username, password })}\n\`);`

### `migrations/0001_baseline_schema.sql`

- L1306 P7 B — Preserve historical migration and database constraint; assess current schema and service. `NEW.reason := COALESCE(NEW.reason, NULLIF(btrim(current_setting('app.audit_reason', true)), ''));`
- L1770 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF reason IS NOT NULL THEN`
- L1968 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: FUNCTION erp_voucher_balance_check(p_voucher_id integer); Type: COMMENT; Schema: public; Owner: -`
- L1971 P7 B — Preserve historical migration and database constraint; assess current schema and service. `COMMENT ON FUNCTION public.erp_voucher_balance_check(p_voucher_id integer) IS '2026-10-voucher-balance-v6';`
- L3091 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(p_reason, ''))) < 10 THEN`
- L3111 P7 B — Preserve historical migration and database constraint; assess current schema and service. `VALUES (p_site, p_stream, p_sequence, v_conflict.id, p_decision, v_name, btrim(p_reason))`
- L3131 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(p_reason, ''))) < 10 THEN`
- L3143 P7 B — Preserve historical migration and database constraint; assess current schema and service. `VALUES (p_site, p_action, v_name, btrim(p_reason))`
- L3283 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'A supervisor correction event must be recorded before voiding a pressing confirmation';`
- L3490 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR LENGTH(TRIM(COALESCE(NEW.revoke_reason,'')))<10`
- L3909 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF NEW.password IS DISTINCT FROM OLD.password THEN`
- L4361 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR LENGTH(TRIM(COALESCE(NEW.revoke_reason,'')))<10`
- L4379 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L4568 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT cash_bank_match_void_consistent CHECK ((((voided_at IS NULL) AND (voided_by IS NULL) AND (void_reason IS NULL)) OR ((voided_at IS NOT NULL) AND (voided_by IS NOT NULL) AND (void_reason IS NOT NULL))))`
- L4690 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L4704 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_hash character(64) NOT NULL,`
- L4706 P7 B — Preserve historical migration and database constraint; assess current schema and service. `note text NOT NULL,`
- L4719 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT fiscal_signoff_revoke CHECK ((((revoked_at IS NULL) AND (revoked_by IS NULL) AND (revoke_reason IS NULL)) OR ((revoked_at IS NOT NULL) AND (revoked_by IS NOT NULL) AND (revoke_reason IS NOT NULL))))`
- L4753 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_hash character(64) NOT NULL,`
- L4849 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT accounting_open_item_matches_void_consistent CHECK ((((voided_at IS NULL) AND (voided_by IS NULL) AND (void_reason IS NULL)) OR ((voided_at IS NOT NULL) AND (voided_by IS NOT NULL) AND (void_reason IS NOT NULL))))`
- L4933 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT rental_expense_link_void_consistent CHECK ((((voided_at IS NULL) AND (voided_by IS NULL) AND (void_reason IS NULL)) OR ((voided_at IS NOT NULL) AND (voided_by IS NOT NULL) AND (void_reason IS NOT NULL))))`
- L4964 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_reference character varying(500) NOT NULL,`
- L4966 P7 B — Preserve historical migration and database constraint; assess current schema and service. `notes text NOT NULL,`
- L4975 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT accounting_unified_release_reviews_notes_check CHECK (((length(TRIM(BOTH FROM notes)) >= 10) AND (length(TRIM(BOTH FROM notes)) <= 2000))),`
- L4978 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT unified_release_review_revocation_consistent CHECK ((((revoked_at IS NULL) AND (revoked_by IS NULL) AND (revoke_reason IS NULL)) OR ((revoked_at IS NOT NULL) AND (revoked_by IS NOT NULL) AND (length(TRIM(BOTH FROM revoke_reason))`
- L5011 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L5014 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT accounting_unified_rollout_policy_reason_check CHECK (((length(TRIM(BOTH FROM reason)) >= 10) AND (length(TRIM(BOTH FROM reason)) <= 1000))),`
- L6902 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L6905 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT cost_center_source_overrides_reason_ck CHECK ((length(btrim(reason)) >= 3))`
- L8758 P7 B — Preserve historical migration and database constraint; assess current schema and service. `gmail_app_password text DEFAULT ''::text NOT NULL,`
- L9461 P7 B — Preserve historical migration and database constraint; assess current schema and service. `fx_rate_confirmed boolean DEFAULT false NOT NULL,`
- L9500 P7 B — Preserve historical migration and database constraint; assess current schema and service. `fx_rate_confirmed boolean DEFAULT false NOT NULL,`
- L10046 P7 B — Preserve historical migration and database constraint; assess current schema and service. `commission_fx_rate_confirmed boolean DEFAULT false NOT NULL,`
- L10068 P7 B — Preserve historical migration and database constraint; assess current schema and service. `freight_fx_rate_confirmed boolean DEFAULT false NOT NULL,`
- L10074 P7 B — Preserve historical migration and database constraint; assess current schema and service. `fx_rate_confirmed boolean DEFAULT false NOT NULL,`
- L10348 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL`
- L10508 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_dispatch_order_consolidations_signoff_ck CHECK ((((reconciled_at IS NULL) AND (reconciled_by_user_id IS NULL) AND (reconciliation_reason IS NULL)) OR ((reconciled_at IS NOT NULL) AND (reconciled_by_user_id IS NOT NULL) AN`
- L10916 P7 B — Preserve historical migration and database constraint; assess current schema and service. `acknowledged_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,`
- L10981 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L11150 P7 B — Preserve historical migration and database constraint; assess current schema and service. `local_confirmation_id integer NOT NULL,`
- L11312 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L11372 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L11478 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmed_native_usd boolean DEFAULT false NOT NULL,`
- L12096 P7 B — Preserve historical migration and database constraint; assess current schema and service. `fx_rate_confirmed boolean DEFAULT false NOT NULL,`
- L12201 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L12433 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmed_at timestamp with time zone DEFAULT now() NOT NULL,`
- L12450 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_void_ck CHECK ((((voided_at IS NULL) AND (voided_by IS NULL)) OR ((voided_at IS NOT NULL) AND (voided_by IS NOT NULL)))),`
- L12451 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_weight_ck CHECK ((weight_kg >= (0)::numeric))`
- L12482 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmation_id integer NOT NULL,`
- L12485 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L12488 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_action_ck CHECK (((action)::text = ANY (ARRAY[('VOID'::character varying)::text, ('RECONFIRM'::character varying)::text]))),`
- L12489 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_distinct_ck CHECK (((replacement_confirmation_id IS NULL) OR (replacement_confirmation_id <> confirmation_id))),`
- L12490 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_reason_ck CHECK ((length(btrim(reason)) > 0))`
- L12524 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason_code character varying(60) NOT NULL,`
- L12530 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_downtime_reason_ck CHECK ((length(btrim((reason_code)::text)) > 0))`
- L15593 P7 B — Preserve historical migration and database constraint; assess current schema and service. `note text DEFAULT ''::text NOT NULL,`
- L15848 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence text NOT NULL,`
- L17929 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L17966 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason_code character varying(40) NOT NULL,`
- L17968 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT retail_cash_reason_accounts_one_target CHECK (((ledger_account_id IS NULL) OR (bank_account_id IS NULL)))`
- L19091 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L19576 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L19725 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_type character varying(80) NOT NULL,`
- L19731 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT sp_production_evidence_status_check CHECK (((status)::text = ANY (ARRAY[('PASS'::character varying)::text, ('FAIL'::character varying)::text, ('RECORDED'::character varying)::text])))`
- L19766 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L19769 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT sp_manual_profit_reason CHECK (((char_length(reason) >= 5) AND (char_length(reason) <= 500)))`
- L21415 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT support_ticket_comments_body_check CHECK ((length(btrim(body)) > 0))`
- L22055 P7 B — Preserve historical migration and database constraint; assess current schema and service. `show_notes_panel boolean DEFAULT true NOT NULL,`
- L22169 P7 B — Preserve historical migration and database constraint; assess current schema and service. `password text NOT NULL,`
- L26334 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: credit_note_items credit_note_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -`
- L26338 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT credit_note_items_pkey PRIMARY KEY (id);`
- L27606 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_edge_pressing_outbox factory_edge_pressing_outbox_site_id_company_id_local_confirmat; Type: CONSTRAINT; Schema: public; Owner: -`
- L27610 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_edge_pressing_outbox_site_id_company_id_local_confirmat UNIQUE (site_id, company_id, local_confirmation_id);`
- L28086 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_pkey; Type: CONSTRAINT; Schema: public; Owner: -`
- L28090 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_pkey PRIMARY KEY (id);`
- L28094 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_tenant_id_uk; Type: CONSTRAINT; Schema: public; Owner: -`
- L28098 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_tenant_id_uk UNIQUE (company_id, id);`
- L28918 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: git_agent_notes git_agent_notes_company_id_agent_name_key; Type: CONSTRAINT; Schema: public; Owner: -`
- L28922 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT git_agent_notes_company_id_agent_name_key UNIQUE (company_id, agent_name);`
- L28926 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: git_agent_notes git_agent_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -`
- L28930 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT git_agent_notes_pkey PRIMARY KEY (id);`
- L29574 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: retail_cash_reason_accounts retail_cash_reason_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -`
- L29578 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT retail_cash_reason_accounts_pkey PRIMARY KEY (id);`
- L30022 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: sp_production_evidence sp_production_evidence_company_id_cutover_id_evidence_type_key; Type: CONSTRAINT; Schema: public; Owner: -`
- L30026 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT sp_production_evidence_company_id_cutover_id_evidence_type_key UNIQUE (company_id, cutover_id, evidence_type);`
- L30030 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: sp_production_evidence sp_production_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: -`
- L30034 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT sp_production_evidence_pkey PRIMARY KEY (id);`
- L30494 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: support_ticket_comments support_ticket_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -`
- L30498 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT support_ticket_comments_pkey PRIMARY KEY (id);`
- L30726 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: user_notes user_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -`
- L30730 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT user_notes_pkey PRIMARY KEY (id);`
- L30734 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: user_notes user_notes_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -`
- L30738 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT user_notes_user_id_key UNIQUE (user_id);`
- L37343 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CREATE TRIGGER users_credential_version_update AFTER UPDATE OF password ON public.users FOR EACH ROW EXECUTE FUNCTION public.rotate_user_credential_version();`
- L38283 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: credit_note_items credit_note_items_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L38287 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT credit_note_items_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE RESTRICT;`
- L38291 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: credit_note_items credit_note_items_stock_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L38295 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT credit_note_items_stock_item_id_fkey FOREIGN KEY (stock_item_id) REFERENCES public.stock_items(id) ON DELETE RESTRICT;`
- L38299 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: credit_note_items credit_note_items_voucher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L38303 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT credit_note_items_voucher_id_fkey FOREIGN KEY (voucher_id) REFERENCES public.vouchers(id) ON DELETE CASCADE;`
- L39527 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_edge_pressing_source_fk FOREIGN KEY (company_id, local_confirmation_id) REFERENCES public.factory_pressing_confirmations(company_id, id) ON DELETE RESTRICT;`
- L39923 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_assignment_fk; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L39927 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_assignment_fk FOREIGN KEY (company_id, assignment_id) REFERENCES public.factory_pressing_assignments(company_id, id) ON DELETE RESTRICT;`
- L39931 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_bale_fk; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L39935 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_bale_fk FOREIGN KEY (company_id, bale_id) REFERENCES public.factory_bales(company_id, id) ON DELETE RESTRICT;`
- L39939 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L39943 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;`
- L39947 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_machine_fk; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L39951 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_machine_fk FOREIGN KEY (company_id, machine_id) REFERENCES public.factory_pressing_machines(company_id, id) ON DELETE RESTRICT;`
- L39955 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_session_fk; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L39959 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_session_fk FOREIGN KEY (company_id, session_id) REFERENCES public.factory_pressing_sessions(company_id, id) ON DELETE RESTRICT;`
- L39963 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_session_identity_fk; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L39967 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_session_identity_fk FOREIGN KEY (company_id, session_id, machine_id, assignment_id, user_id) REFERENCES public.factory_pressing_sessions(company_id, id, machine_id, assignment_id, user_id) ON DE`
- L39971 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: factory_pressing_confirmations factory_pressing_confirmations_shift_fk; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L39975 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_shift_fk FOREIGN KEY (company_id, shift_id) REFERENCES public.factory_pressing_shifts(company_id, id) ON DELETE RESTRICT;`
- L39991 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_corrections_original_fk FOREIGN KEY (company_id, confirmation_id) REFERENCES public.factory_pressing_confirmations(company_id, id) ON DELETE RESTRICT;`
- L39999 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_corrections_replacement_fk FOREIGN KEY (company_id, replacement_confirmation_id) REFERENCES public.factory_pressing_confirmations(company_id, id) ON DELETE RESTRICT;`
- L41723 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: retail_cash_reason_accounts retail_cash_reason_accounts_bank_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L41727 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT retail_cash_reason_accounts_bank_account_id_fkey FOREIGN KEY (bank_account_id) REFERENCES public.bank_accounts(id) ON DELETE RESTRICT;`
- L41731 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: retail_cash_reason_accounts retail_cash_reason_accounts_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L41735 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT retail_cash_reason_accounts_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;`
- L41739 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: retail_cash_reason_accounts retail_cash_reason_accounts_ledger_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L41743 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT retail_cash_reason_accounts_ledger_account_id_fkey FOREIGN KEY (ledger_account_id) REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT;`
- L42795 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: support_ticket_comments support_ticket_comments_ticket_fk; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L42799 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT support_ticket_comments_ticket_fk FOREIGN KEY (company_id, ticket_id) REFERENCES public.support_tickets(company_id, id);`
- L42963 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Name: user_notes user_notes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -`
- L42967 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT user_notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;`

### `migrations/0002_reference_data.sql`

- L12 P7 B — Preserve historical migration and database constraint; assess current schema and service. `INSERT INTO public.export_settings (id, gmail_user, gmail_app_password, schedule_enabled)`

### `migrations/0007_intercompany_container_trading.sql`

- L183 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT intercompany_import_state CHECK (state IN ('pending', 'confirmed', 'failed')),`
- L321 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence JSONB NOT NULL DEFAULT '{}'::jsonb,`
- L334 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_fingerprint VARCHAR(64) NOT NULL,`
- L396 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD COLUMN IF NOT EXISTS charges_confirmed BOOLEAN NOT NULL DEFAULT FALSE,`
- L401 P7 B — Preserve historical migration and database constraint; assess current schema and service. `DROP CONSTRAINT IF EXISTS intercompany_import_confirmed_charge_evidence;`
- L403 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT intercompany_import_confirmed_charge_evidence CHECK (`
- L405 P7 B — Preserve historical migration and database constraint; assess current schema and service. `(charge_evidence_reference IS NOT NULL AND length(btrim(charge_evidence_reference)) >= 3)`
- L742 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL,`
- L743 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence JSONB NOT NULL DEFAULT '{}'::jsonb,`
- L748 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_trade_revision_kind CHECK(kind IN ('line_edit','shared_invoice_confirm','shared_invoice_reallocate')),`
- L763 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_reference TEXT NOT NULL,`
- L773 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_invoice_state CHECK(state IN ('draft','confirmed')),`
- L775 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_invoice_evidence CHECK(length(btrim(evidence_reference)) >= 3),`
- L776 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_invoice_confirm_date CHECK(state <> 'confirmed' OR confirmed_at IS NOT NULL)`
- L1006 P7 B — Preserve historical migration and database constraint; assess current schema and service. `WHERE id=invoice_id_to_check AND state='confirmed';`
- L1032 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CREATE CONSTRAINT TRIGGER ic_shared_invoice_face_after_confirm`
- L1129 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmation_evidence TEXT NOT NULL,`
- L1143 P7 B — Preserve historical migration and database constraint; assess current schema and service. `status VARCHAR(12) NOT NULL DEFAULT 'confirmed',`
- L1158 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Original-currency evidence must always reconcile to the exact USD-base`
- L1166 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_payments_evidence_check CHECK(length(btrim(transfer_reference))>=5 AND length(btrim(confirmation_evidence))>=8),`
- L1168 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_payments_status_check CHECK(status IN ('confirmed','reversed')),`
- L1177 P7 B — Preserve historical migration and database constraint; assess current schema and service. `AND reversal_date IS NOT NULL AND length(btrim(reversal_reason))>=3 AND reversal_key IS NOT NULL AND reversal_fingerprint IS NOT NULL`
- L1195 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL,`
- L1265 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF total_paid<0 OR (NEW.confirmed_landed_cost IS NOT NULL AND total_paid>NEW.confirmed_landed_cost) THEN`
- L1551 P7 B — Preserve historical migration and database constraint; assess current schema and service. `arrival_evidence TEXT NOT NULL CHECK(length(btrim(arrival_evidence))>=8),`
- L1552 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL CHECK(length(btrim(reason))>=3),`
- L1586 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL CHECK(length(btrim(reason))>=3),`
- L1587 P7 B — Preserve historical migration and database constraint; assess current schema and service. `cancellation_evidence TEXT NOT NULL CHECK(length(btrim(cancellation_evidence))>=8),`
- L1632 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`
- L1695 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'All received destination item values must equal confirmed linked GIT cost';`
- L1829 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Cancellation credit evidence must match original pair release rows';`
- L1843 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Financial evidence must remain locked even AFTER a trade is canceled.`

### `migrations/0023_universal_excel_report_builder.sql`

- L130 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L141 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT report_manual_input_history_reason_ck CHECK (char_length(reason) > 0)`

### `migrations/0036_user_feature_overrides.sql`

- L16 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT user_feature_overrides_reason_check CHECK (reason IS NULL OR length(reason) <= 500)`

### `migrations/0040_properties_historical_cost_revisions.sql`

- L64 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'supplierAdjustmentReference','')))<5`
- L65 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'documentEvidence','')))<8`
- L170 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`
- L279 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Cancellation credit evidence must match original pair release rows';`

### `migrations/0042_properties_verified_factory_and_historical_routing.sql`

- L127 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT properties_factory_export_evidence_ck CHECK (`

### `migrations/0044_properties_factory_authority_and_receiving.sql`

- L184 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF reason IS NOT NULL THEN RAISE EXCEPTION '%',reason; END IF;`
- L204 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF reason IS NOT NULL THEN RAISE EXCEPTION '%',reason; END IF;`

### `migrations/0045_properties_atomic_verified_factory_import.sql`

- L13 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Verified Factory import must complete atomically with its original purchase evidence';`

### `migrations/0047_linked_destination_local_receipt_charges.sql`

- L45 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`
- L131 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'All received destination item values must equal confirmed linked GIT cost';`

### `migrations/0048_properties_freight_handover_cost_revisions.sql`

- L122 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'supplierAdjustmentReference','')))<5`
- L123 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'documentEvidence','')))<8`

### `migrations/0050_properties_historical_cost_chain_record_scope.sql`

- L60 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'supplierAdjustmentReference','')))<5`
- L61 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'documentEvidence','')))<8`

### `migrations/0053_account_statement_handover.sql`

- L58 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL CHECK(length(btrim(reason))>=5),`
- L59 P7 B — Preserve historical migration and database constraint; assess current schema and service. `document_evidence text NOT NULL CHECK(length(btrim(document_evidence))>=5),`

### `migrations/0056_linked_receipt_loan_agent_accounts.sql`

- L35 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`

### `migrations/0061_linked_local_charge_payments.sql`

- L109 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`
- L228 P7 B — Preserve historical migration and database constraint; assess current schema and service. `rec record; v record; charge jsonb; n integer; i integer; target integer; label text; phrase text;`
- L284 P7 B — Preserve historical migration and database constraint; assess current schema and service. `phrase := label||' paid for '||rec.container_number;`
- L288 P7 B — Preserve historical migration and database constraint; assess current schema and service. `description=phrase, total_amount=(charge->>'amount')::numeric WHERE id=v.id;`
- L292 P7 B — Preserve historical migration and database constraint; assess current schema and service. `INTO target USING public.ic_split_payment_voucher_number(v.company_id,v.voucher_date), phrase, (charge->>'amount')::numeric, v.id;`
- L295 P7 B — Preserve historical migration and database constraint; assess current schema and service. `UPDATE public.voucher_entries SET narration=phrase WHERE id IN (entry_ids[2*i+1],entry_ids[2*i+2]);`

### `migrations/0062_linked_receipt_reversal_lifecycle.sql`

- L134 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(NEW.payload->>'reason','')))<3`
- L136 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(NEW.payload->>'localChargeEvidence','')))<8))`

### `migrations/0063_properties_historical_identity_corrections.sql`

- L245 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'supplierAdjustmentReference','')))<5`
- L246 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(COALESCE(r.evidence->>'documentEvidence','')))<8`

### `migrations/0066_pressing_capture_time.sql`

- L15 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD COLUMN confirmed_at_source character varying(20) DEFAULT 'server' NOT NULL,`
- L16 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT factory_pressing_confirmations_confirmed_at_source_ck`
- L17 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CHECK (confirmed_at_source IN ('server', 'device', 'server_fallback'));`

### `migrations/0069_runtime_app_role.sql`

- L5 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- user that is a member of it (password from the secret manager, never in`

### `migrations/0075_excel_linked_offload_local_charges.sql`

- L35 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`

### `migrations/0076_erp_management_period_lock.sql`

- L10 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L64 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF NEW.revision <> COALESCE(last_event.revision,0)+1 OR btrim(NEW.reason)='' OR btrim(NEW.actor_id)='' THEN`

### `migrations/0077_management_source_corrections.sql`

- L12 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text NOT NULL,`
- L30 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF NEW.source_kind NOT IN ('payroll','container-charge') OR NEW.source_id<=0 OR btrim(NEW.reason)='' OR btrim(NEW.actor_id)='' OR jsonb_typeof(NEW.payload)<>'object' THEN`

### `migrations/0078_management_lock_coverage_and_deduction_sources.sql`

- L158 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF NEW.source_kind NOT IN ('payroll','container-charge','container-line') OR NEW.source_id<=0 OR btrim(NEW.reason)='' OR btrim(NEW.actor_id)='' OR jsonb_typeof(NEW.payload)<>'object' THEN`
- L239 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence text NOT NULL CHECK (btrim(evidence) <> ''),`

### `migrations/0079_portable_management_guard_scope.sql`

- L307 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF NEW.source_kind NOT IN ('payroll','container-charge','container-line') OR NEW.source_id<=0 OR btrim(NEW.reason)='' OR btrim(NEW.actor_id)='' OR jsonb_typeof(NEW.payload)<>'object' THEN`

### `migrations/0080_linked_periodic_offload_reversal.sql`

- L63 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`
- L264 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(NEW.payload->>'reason','')))<3`
- L266 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(NEW.payload->>'localChargeEvidence','')))<8))`

### `migrations/0089_retail_online_order_decisions.sql`

- L9 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason text CHECK (length(reason)<=500),`

### `migrations/0092_periodic_linked_receipt_negative_stock_reversal.sql`

- L45 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(NEW.payload->>'reason','')))<3`
- L47 P7 B — Preserve historical migration and database constraint; assess current schema and service. `OR length(btrim(coalesce(NEW.payload->>'localChargeEvidence','')))<8))`

### `migrations/archive/controlled-v2/20261111_004_factory_container_columns.sql`

- L25 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ALTER TABLE public.factory_containers ADD COLUMN IF NOT EXISTS fx_rate_confirmed BOOLEAN NOT NULL DEFAULT false;`
- L41 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ALTER TABLE public.factory_containers ADD COLUMN IF NOT EXISTS freight_fx_rate_confirmed BOOLEAN NOT NULL DEFAULT false;`
- L53 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ALTER TABLE public.factory_containers ADD COLUMN IF NOT EXISTS commission_fx_rate_confirmed BOOLEAN NOT NULL DEFAULT false;`

### `migrations/archive/legacy/0004_user_credential_versions.sql`

- L29 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF NEW.password IS DISTINCT FROM OLD.password THEN`
- L46 P7 B — Preserve historical migration and database constraint; assess current schema and service. `AFTER UPDATE OF password ON users`

### `migrations/archive/legacy/20261005_001_retail_financial_core.sql`

- L45 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL,`

### `migrations/archive/legacy/20261009_002_retail_cash_and_inventory_ledger.sql`

- L13 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason_code VARCHAR(40) NOT NULL,`
- L18 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT retail_cash_reason_accounts_one_target`

### `migrations/archive/legacy/20261019_factory_fx_agent_wallets.sql`

- L9 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmed_native_usd BOOLEAN NOT NULL DEFAULT false,`

### `migrations/archive/legacy/20261021_003_cost_centers_phase5_automation.sql`

- L43 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL,`
- L50 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT cost_center_source_overrides_reason_ck CHECK(length(btrim(reason))>=3)`

### `migrations/archive/legacy/20261024_001_permissions_control_center_shadow.sql`

- L64 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL CHECK(length(btrim(reason)) BETWEEN 10 AND 500),`

### `migrations/archive/legacy/20261027_001_factory_pressing_machine_tracking.sql`

- L99 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),`
- L104 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_bale_fk FOREIGN KEY (company_id, bale_id) REFERENCES factory_bales (company_id, id) ON DELETE RESTRICT,`
- L105 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_machine_fk FOREIGN KEY (company_id, machine_id) REFERENCES factory_pressing_machines (company_id, id) ON DELETE RESTRICT,`
- L106 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_assignment_fk FOREIGN KEY (company_id, assignment_id) REFERENCES factory_pressing_assignments (company_id, id) ON DELETE RESTRICT,`
- L107 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_session_fk FOREIGN KEY (company_id, session_id) REFERENCES factory_pressing_sessions (company_id, id) ON DELETE RESTRICT,`
- L108 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_shift_fk FOREIGN KEY (company_id, shift_id) REFERENCES factory_pressing_shifts (company_id, id) ON DELETE RESTRICT,`
- L109 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_weight_ck CHECK (weight_kg >= 0),`
- L110 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_confirmations_void_ck CHECK ((voided_at IS NULL AND voided_by IS NULL) OR (voided_at IS NOT NULL AND voided_by IS NOT NULL))`
- L131 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason_code VARCHAR(60) NOT NULL,`
- L139 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_downtime_reason_ck CHECK (length(btrim(reason_code)) > 0)`
- L149 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmation_id INTEGER NOT NULL,`
- L152 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL,`
- L155 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_original_fk FOREIGN KEY (company_id, confirmation_id) REFERENCES factory_pressing_confirmations (company_id, id) ON DELETE RESTRICT,`
- L156 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_replacement_fk FOREIGN KEY (company_id, replacement_confirmation_id) REFERENCES factory_pressing_confirmations (company_id, id) ON DELETE RESTRICT,`
- L157 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_action_ck CHECK (action IN ('VOID','RECONFIRM')),`
- L158 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_reason_ck CHECK (length(btrim(reason)) > 0),`
- L159 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT factory_pressing_corrections_distinct_ck CHECK (replacement_confirmation_id IS NULL OR replacement_confirmation_id <> confirmation_id)`
- L208 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'factory_pressing_confirmations_session_identity_fk' AND conrelid = 'factory_pressing_confirmations'::regclass) THEN`
- L209 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ALTER TABLE factory_pressing_confirmations ADD CONSTRAINT factory_pressing_confirmations_session_identity_fk`
- L234 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'A supervisor correction event must be recorded before voiding a pressing confirmation';`

### `migrations/archive/legacy/20261105_001_intercompany_phase1_foundation.sql`

- L151 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT intercompany_import_state CHECK (state IN ('pending', 'confirmed', 'failed')),`
- L289 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence JSONB NOT NULL DEFAULT '{}'::jsonb,`
- L302 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_fingerprint VARCHAR(64) NOT NULL,`

### `migrations/archive/legacy/20261105_001_ticket_management_phase1.sql`

- L49 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT support_ticket_comments_ticket_fk FOREIGN KEY(company_id,ticket_id) REFERENCES support_tickets(company_id,id)`

### `migrations/archive/legacy/20261105_002_intercompany_phase2_import.sql`

- L39 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD COLUMN IF NOT EXISTS charges_confirmed BOOLEAN NOT NULL DEFAULT FALSE,`
- L44 P7 B — Preserve historical migration and database constraint; assess current schema and service. `DROP CONSTRAINT IF EXISTS intercompany_import_confirmed_charge_evidence;`
- L46 P7 B — Preserve historical migration and database constraint; assess current schema and service. `ADD CONSTRAINT intercompany_import_confirmed_charge_evidence CHECK (`
- L48 P7 B — Preserve historical migration and database constraint; assess current schema and service. `(charge_evidence_reference IS NOT NULL AND length(btrim(charge_evidence_reference)) >= 3)`

### `migrations/archive/legacy/20261105_003_intercompany_phase3_sync.sql`

- L27 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL,`
- L28 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence JSONB NOT NULL DEFAULT '{}'::jsonb,`
- L33 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_trade_revision_kind CHECK(kind IN ('line_edit','shared_invoice_confirm','shared_invoice_reallocate')),`
- L48 P7 B — Preserve historical migration and database constraint; assess current schema and service. `evidence_reference TEXT NOT NULL,`
- L58 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_invoice_state CHECK(state IN ('draft','confirmed')),`
- L60 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_invoice_evidence CHECK(length(btrim(evidence_reference)) >= 3),`
- L61 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_invoice_confirm_date CHECK(state <> 'confirmed' OR confirmed_at IS NOT NULL)`
- L289 P7 B — Preserve historical migration and database constraint; assess current schema and service. `WHERE id=invoice_id_to_check AND state='confirmed';`
- L313 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CREATE CONSTRAINT TRIGGER ic_shared_invoice_face_after_confirm`

### `migrations/archive/legacy/20261105_004_intercompany_phase4_payments.sql`

- L11 P7 B — Preserve historical migration and database constraint; assess current schema and service. `confirmation_evidence TEXT NOT NULL,`
- L25 P7 B — Preserve historical migration and database constraint; assess current schema and service. `status VARCHAR(12) NOT NULL DEFAULT 'confirmed',`
- L40 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Original-currency evidence must always reconcile to the exact USD-base`
- L48 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_payments_evidence_check CHECK(length(btrim(transfer_reference))>=5 AND length(btrim(confirmation_evidence))>=8),`
- L50 P7 B — Preserve historical migration and database constraint; assess current schema and service. `CONSTRAINT ic_payments_status_check CHECK(status IN ('confirmed','reversed')),`
- L59 P7 B — Preserve historical migration and database constraint; assess current schema and service. `AND reversal_date IS NOT NULL AND length(btrim(reversal_reason))>=3 AND reversal_key IS NOT NULL AND reversal_fingerprint IS NOT NULL`
- L77 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL,`
- L145 P7 B — Preserve historical migration and database constraint; assess current schema and service. `IF total_paid<0 OR (NEW.confirmed_landed_cost IS NOT NULL AND total_paid>NEW.confirmed_landed_cost) THEN`

### `migrations/archive/legacy/20261105_005_intercompany_phase5_lifecycle.sql`

- L18 P7 B — Preserve historical migration and database constraint; assess current schema and service. `arrival_evidence TEXT NOT NULL CHECK(length(btrim(arrival_evidence))>=8),`
- L19 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL CHECK(length(btrim(reason))>=3),`
- L53 P7 B — Preserve historical migration and database constraint; assess current schema and service. `reason TEXT NOT NULL CHECK(length(btrim(reason))>=3),`
- L54 P7 B — Preserve historical migration and database constraint; assess current schema and service. `cancellation_evidence TEXT NOT NULL CHECK(length(btrim(cancellation_evidence))>=8),`
- L99 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Receipt must use the canonical unreceived container and confirmed landed cost';`
- L160 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'All received destination item values must equal confirmed linked GIT cost';`
- L291 P7 B — Preserve historical migration and database constraint; assess current schema and service. `RAISE EXCEPTION 'Cancellation credit evidence must match original pair release rows';`
- L304 P7 B — Preserve historical migration and database constraint; assess current schema and service. `-- Financial evidence must remain locked even AFTER a trade is canceled.`

