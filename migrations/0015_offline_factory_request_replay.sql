-- 0015_offline_factory_request_replay.sql
--
-- Full offline mode (Phase E). A factory screen used on a PC offline is
-- recorded as the request the person made (`factory.request.v1`) together with
-- the rows it changed, and the cloud replays that request through the live
-- route (server/edge/phase9FactoryRequestApply.ts). This adds what that
-- replay needs from the database:
--
-- 1. factory_edge_pc_record_map may now file any table's row a PC created
--    (record type 'row:<table>'), so later entries naming it are translated.
-- 2. factory_edge_row_json(table, key): one row as JSON, to compare it with
--    the row the PC saw before its change (a changed row is held for review).
-- 3. factory_edge_serial_position(table): where the table's id sequence
--    stands, read before the replay.
-- 4. factory_edge_pc_row_digests: each row a replay wrote for a PC, as the
--    replay left it (SHA-256), so a later request from that PC is held only
--    when someone changed the row in the cloud since.
-- 5. factory_edge_rows_inserted_since(table, position) (with
--    factory_edge_xid_is_current): the rows of the
--    table the CURRENT transaction inserted after that position, so the rows
--    the replay created can be paired with the PC's own.
--
-- The functions run with the caller's rights (SECURITY INVOKER): they read
-- only what the caller may read and change nothing. Additive only: no
-- existing row is changed, and every record type already allowed stays
-- allowed.

ALTER TABLE factory_edge_pc_record_map DROP CONSTRAINT IF EXISTS factory_edge_pc_record_map_type_check;
ALTER TABLE factory_edge_pc_record_map
  ADD CONSTRAINT factory_edge_pc_record_map_type_check
  CHECK (record_type IN ('customer', 'ledger_account', 'supplier') OR record_type ~ '^row:[a-z][a-z0-9_]{0,62}$');

CREATE TABLE IF NOT EXISTS factory_edge_pc_row_digests (
  site_id uuid NOT NULL,
  company_id integer NOT NULL REFERENCES companies(id),
  table_name text NOT NULL,
  row_key text NOT NULL,
  sha256 character(64) NOT NULL,
  operation_id uuid NOT NULL,
  written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT factory_edge_pc_row_digests_pkey PRIMARY KEY (site_id, table_name, row_key),
  CONSTRAINT factory_edge_pc_row_digests_table_check CHECK (table_name ~ '^[a-z][a-z0-9_]{0,62}$'),
  CONSTRAINT factory_edge_pc_row_digests_sha_check CHECK (sha256 ~ '^[0-9a-f]{64}$')
);

CREATE OR REPLACE FUNCTION factory_edge_row_json(p_table text, p_key jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY INVOKER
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
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE %s', p_table, cond) INTO result;
  RETURN result;
END
$$;

CREATE OR REPLACE FUNCTION factory_edge_serial_position(p_table text) RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY INVOKER
    AS $$
DECLARE
  seq text;
  position bigint;
BEGIN
  IF to_regclass(format('public.%I', p_table)) IS NULL THEN
    RETURN NULL;
  END IF;
  seq := pg_get_serial_sequence(format('public.%I', p_table), 'id');
  IF seq IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE format('SELECT CASE WHEN is_called THEN last_value ELSE last_value - 1 END FROM %s', seq) INTO position;
  RETURN position;
END
$$;

-- Whether a row's creating transaction id (its xmin) is this transaction or
-- one of its savepoints: a visible row whose creator is still in progress can
-- only have been written by this transaction.
CREATE OR REPLACE FUNCTION factory_edge_xid_is_current(p_xid xid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY INVOKER
    AS $$
DECLARE
  top bigint := pg_current_xact_id()::text::bigint;
  top_low bigint := top & 4294967295;
  epoch bigint := top >> 32;
  low bigint := p_xid::text::bigint;
BEGIN
  IF low < 3 THEN
    RETURN false; -- bootstrap or frozen
  END IF;
  -- Ids of this transaction's savepoints come just after its own id; anything
  -- far above it belongs to the previous epoch (an older, finished one).
  IF low > top_low + 100000000 THEN
    IF epoch = 0 THEN
      RETURN false;
    END IF;
    epoch := epoch - 1;
  ELSIF top_low > 4194967295 AND low < 100000000 THEN
    epoch := epoch + 1;
  END IF;
  RETURN pg_xact_status(((epoch << 32) | low)::text::xid8) = 'in progress';
END
$$;

CREATE OR REPLACE FUNCTION factory_edge_rows_inserted_since(p_table text, p_after bigint) RETURNS SETOF bigint
    LANGUAGE plpgsql STABLE SECURITY INVOKER
    AS $$
BEGIN
  IF to_regclass(format('public.%I', p_table)) IS NULL OR p_after IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY EXECUTE format(
    'SELECT t.id::bigint FROM public.%I t WHERE t.id > $1 AND factory_edge_xid_is_current(t.xmin) ORDER BY t.id',
    p_table)
  USING p_after;
END
$$;
