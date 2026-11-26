-- 0024_offline_factory_replay_row_lock.sql
--
-- Full offline mode (Phase E). Before replaying a factory request made on a
-- PC, the cloud checks that each row the PC changed is still the row the PC
-- saw (server/edge/phase9FactoryRequestApply.ts). That check now reads the row
-- with a row lock (FOR UPDATE) held by the replay's transaction, so an online
-- change can no longer slip in between the check and the replay's own write:
-- the online write waits for the replay, and the replay sees the row it
-- checked.
--
-- Additive only: one new function, SECURITY INVOKER (the caller's rights),
-- reading one row; no existing object or row changes.

CREATE OR REPLACE FUNCTION factory_edge_lock_row_json(p_table text, p_key jsonb) RETURNS jsonb
    LANGUAGE plpgsql VOLATILE SECURITY INVOKER
    AS $$
DECLARE
  rel regclass := to_regclass(format('public.%I', p_table));
  cond text;
  result jsonb;
BEGIN
  IF rel IS NULL OR p_key IS NULL OR jsonb_typeof(p_key) <> 'object' OR p_key = '{}'::jsonb THEN
    RETURN NULL;
  END IF;
  SELECT string_agg(format('t.%I::text = %L', k, p_key ->> k), ' AND ') INTO cond
    FROM jsonb_object_keys(p_key) AS k;
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s FOR UPDATE', p_table, cond) INTO result;
  RETURN result;
END
$$;
