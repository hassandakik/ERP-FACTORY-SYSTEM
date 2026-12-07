-- Run each SELECT through the Render read-only PostgreSQL connector.
-- These queries return metadata, estimates and aggregate counters only.

-- state
SELECT statement_timestamp() AS captured_at, current_setting('server_version') AS postgres_version, current_setting('transaction_read_only') AS read_only, pg_database_size(current_database()) AS database_bytes, to_regclass('pg_stat_statements') IS NOT NULL AS has_statement_stats, d.stats_reset, d.xact_commit, d.xact_rollback, d.blks_read, d.blks_hit, d.temp_files, d.temp_bytes, d.deadlocks, d.numbackends FROM pg_stat_database d WHERE datname=current_database();

-- tables
SELECT relname, n_live_tup, n_dead_tup, seq_scan, idx_scan FROM pg_stat_user_tables WHERE schemaname='public' AND (relname ~ 'factory_bale|stock_movement|journal_entr|voucher|payroll|stock_entr|factory_customer|supplier|ledger') ORDER BY n_live_tup DESC, relname LIMIT 22;

-- fingerprints
WITH ranked AS (
 SELECT queryid::text AS fingerprint, calls, round(total_exec_time::numeric,1) AS total_ms, round(mean_exec_time::numeric,2) AS mean_ms, round(max_exec_time::numeric,2) AS max_ms, shared_blks_read, temp_blks_written,
 CASE WHEN query ~* '\mfactory_bales\M' THEN 'factory_bales' WHEN query ~* '\mvoucher_entries\M' THEN 'voucher_entries' WHEN query ~* '\mcanonical_stock_movements\M' THEN 'canonical_stock_movements' WHEN query ~* '\mfactory_payrolls\M' THEN 'factory_payrolls' ELSE 'other' END AS first_matched_relation
 FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query ~* '(factory_bales|voucher_entries|canonical_stock_movements|factory_payrolls)' AND calls >= 10)
SELECT * FROM ranked ORDER BY total_ms DESC LIMIT 12;

-- reset
SELECT stats_reset, dealloc FROM pg_stat_statements_info;

-- history
SELECT queryid::text AS fingerprint, calls, stats_since, round(mean_exec_time::numeric,2) AS mean_ms, round(max_exec_time::numeric,2) AS max_ms, temp_blks_written, CASE WHEN lower(query) LIKE '%bale_ids%' THEN 'deferred page detail' ELSE 'other grouped history shape' END AS shape FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND lower(query) LIKE '%from factory_bales fb%' AND lower(query) LIKE '%"totalbales"%' AND lower(query) LIKE '%jsonb_agg%' AND lower(query) LIKE '%"stockentrydate"%' AND lower(query) NOT LIKE '%pg_stat_statements%' ORDER BY total_exec_time DESC LIMIT 10;
