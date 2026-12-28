-- What a complete copy must match: the rows of every table, and the money and stock
-- totals. Tab-separated lines, sorted by name. Sign-in sessions are not backed up.
SELECT format('SELECT %L, count(*)::text FROM %s', c.oid::regclass::text, c.oid::regclass)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind = 'r' AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
   AND c.oid <> 'public.session'::regclass
 ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
\gexec
SELECT 'total: voucher debits', coalesce(sum(debit_amount), 0)::text FROM public.voucher_entries;
SELECT 'total: voucher credits', coalesce(sum(credit_amount), 0)::text FROM public.voucher_entries;
SELECT 'total: stock quantity', coalesce(sum(quantity), 0)::text FROM public.inventory;
SELECT 'total: stock value', coalesce(sum(total_value), 0)::text FROM public.inventory;
SELECT 'total: factory bale kg', coalesce(sum(weight_kg), 0)::text FROM public.factory_bales;
