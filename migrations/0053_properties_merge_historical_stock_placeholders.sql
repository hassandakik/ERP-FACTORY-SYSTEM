-- Replace Properties "IC-HIST-<company>-<item>" placeholder stock items with the
-- real destination codes, and add the destination aliases.
--
-- The historical OTW cutover created one Properties placeholder per destination
-- stock item whenever the same supplier barcode (e.g. EG11734) was named
-- slightly differently in several destination companies. The barcode is the
-- same physical product, so Properties must hold ONE item under that code.
--
-- For every original code recorded in the immutable
-- 'properties-historical-stock-source-identity' audit proofs:
--   * the kept item is the existing active Properties item that already owns
--     the code, else the placeholder of Kinshasa (company 8), else the oldest
--     placeholder; a kept placeholder is renamed to the original code;
--   * every other placeholder is merged into it: its historical PO lines and
--     aliases move to the kept item, it is soft-deleted as "[MERGED] ..." and a
--     stock_item_merge_logs row records the repointed lines;
--   * the destination aliases recorded in the proofs are added to the kept
--     item unless another Properties item already owns that code or alias.
--
-- Placeholders hold no inventory. A code group whose placeholders have stock,
-- or any reference other than historical PO lines/aliases/zero inventory rows,
-- or whose units differ, or whose code is owned by an unrelated item, is
-- skipped and recorded. Nothing else (amounts, line descriptions) changes.
-- Every outcome is written to intercompany_audit_events.

SELECT set_config('app.company_scope_maintenance', 'on', true);
SELECT set_config('app.current_company_id', '13', true);

-- Only the item reference of historical PO lines changes. These guards forbid
-- any line update, so they are lifted inside this migration's transaction.
ALTER TABLE public.po_line_items DISABLE TRIGGER properties_historical_line_guard;
ALTER TABLE public.po_line_items DISABLE TRIGGER intercompany_legacy_po_line_guard;
ALTER TABLE public.po_line_items DISABLE TRIGGER ic_phase5_canceled_line_lock;

DO $merge$
DECLARE
  g RECORD;
  r RECORD;
  fk RECORD;
  dup_id integer;
  kept_id integer;
  kept_code text;
  kept_name text;
  kept_uom text;
  owner_id integer;
  owner_deleted timestamp;
  alias_owner integer;
  moved integer[];
  refs bigint;
  merged_ids integer[];
  old_codes text[];
  al text;
  merged integer := 0;
  groups_done integer := 0;
  skipped integer := 0;
  aliases_added integer := 0;
BEGIN
  CREATE TEMP TABLE _ichist ON COMMIT DROP AS
  SELECT ev.event_key,
         (ev.payload->>'propertiesStockItemId')::integer AS pid,
         (ev.payload->>'erpCompanyId')::integer AS src,
         (ev.payload->>'erpStockItemId')::integer AS eid,
         btrim(ev.payload->'original'->>'code') AS ocode,
         COALESCE(ev.payload->'original'->'aliases', '[]'::jsonb) AS oaliases,
         si.code AS cur_code,
         si.uom AS cur_uom
    FROM public.intercompany_audit_events ev
    JOIN public.stock_items si
      ON si.id = (ev.payload->>'propertiesStockItemId')::integer AND si.company_id = 13
   WHERE ev.source_company_id = 13
     AND ev.event_type = 'properties-historical-stock-source-identity'
     AND si.code LIKE 'IC-HIST-%'
     AND si.code NOT LIKE 'IC-HIST-G-%'
     AND si.deleted_at IS NULL
     AND COALESCE(btrim(ev.payload->'original'->>'code'), '') <> '';

  FOR g IN
    SELECT upper(ocode) AS k,
           array_agg(pid ORDER BY (src <> 8), pid) AS pids,
           count(DISTINCT upper(btrim(cur_uom))) AS uoms,
           min(upper(btrim(cur_uom))) AS uom
      FROM _ichist
     GROUP BY upper(ocode)
     ORDER BY 1
  LOOP
    BEGIN
      IF g.uoms <> 1 THEN
        RAISE EXCEPTION 'placeholders of % have different units', g.k;
      END IF;

      owner_id := NULL;
      owner_deleted := NULL;
      SELECT id, deleted_at INTO owner_id, owner_deleted
        FROM public.stock_items
       WHERE company_id = 13 AND upper(btrim(code)) = g.k AND NOT (id = ANY (g.pids))
       ORDER BY deleted_at NULLS FIRST, id
       LIMIT 1;
      IF owner_id IS NOT NULL THEN
        SELECT code, name, uom INTO kept_code, kept_name, kept_uom
          FROM public.stock_items WHERE id = owner_id AND active AND deleted_at IS NULL;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'code % belongs to an inactive or deleted Properties item %', g.k, owner_id;
        END IF;
        IF upper(btrim(kept_uom)) <> g.uom THEN
          RAISE EXCEPTION 'existing Properties item % has unit %, placeholders have %', owner_id, kept_uom, g.uom;
        END IF;
      END IF;

      alias_owner := NULL;
      SELECT stock_item_id INTO alias_owner
        FROM public.stock_item_code_aliases
       WHERE company_id = 13 AND upper(btrim(alias_code)) = g.k
         AND stock_item_id IS DISTINCT FROM owner_id
       ORDER BY (stock_item_id = ANY (g.pids)) DESC, id
       LIMIT 1;
      IF alias_owner IS NOT NULL AND NOT (alias_owner = ANY (g.pids)) THEN
        RAISE EXCEPTION 'code % is an alias of unrelated Properties item %', g.k, alias_owner;
      END IF;

      IF owner_id IS NOT NULL THEN
        kept_id := owner_id;
      ELSE
        kept_id := COALESCE(alias_owner, g.pids[1]);
        -- The code becomes the primary code; drop it as an alias of the group.
        DELETE FROM public.stock_item_code_aliases
         WHERE company_id = 13 AND upper(btrim(alias_code)) = g.k AND stock_item_id = ANY (g.pids);
        UPDATE public.stock_items
           SET code = (SELECT ocode FROM _ichist WHERE pid = kept_id)
         WHERE id = kept_id;
      END IF;
      SELECT code, name INTO kept_code, kept_name FROM public.stock_items WHERE id = kept_id;

      merged_ids := ARRAY[]::integer[];
      old_codes := ARRAY(SELECT cur_code FROM _ichist WHERE pid = ANY (g.pids) ORDER BY pid);

      FOREACH dup_id IN ARRAY g.pids LOOP
        CONTINUE WHEN dup_id = kept_id;

        IF EXISTS (SELECT 1 FROM public.inventory
                    WHERE stock_item_id = dup_id AND (quantity <> 0 OR total_value <> 0)) THEN
          RAISE EXCEPTION 'placeholder % holds stock', dup_id;
        END IF;
        FOR fk IN
          SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
           WHERE c.contype = 'f' AND c.confrelid = 'public.stock_items'::regclass
             AND c.conrelid::regclass::text NOT IN ('po_line_items', 'stock_item_code_aliases', 'inventory')
        LOOP
          EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', fk.tbl, fk.col) INTO refs USING dup_id;
          IF refs > 0 THEN
            RAISE EXCEPTION 'placeholder % is referenced by %', dup_id, fk.tbl;
          END IF;
        END LOOP;

        DELETE FROM public.inventory WHERE stock_item_id = dup_id;

        WITH u AS (
          UPDATE public.po_line_items SET stock_item_id = kept_id WHERE stock_item_id = dup_id RETURNING id
        )
        SELECT COALESCE(array_agg(id ORDER BY id), ARRAY[]::integer[]) INTO moved FROM u;

        DELETE FROM public.stock_item_code_aliases a
         WHERE a.stock_item_id = dup_id
           AND (upper(btrim(a.alias_code)) = upper(btrim(kept_code))
                OR EXISTS (SELECT 1 FROM public.stock_item_code_aliases k
                            WHERE k.stock_item_id = kept_id
                              AND upper(btrim(k.alias_code)) = upper(btrim(a.alias_code))));
        UPDATE public.stock_item_code_aliases SET stock_item_id = kept_id WHERE stock_item_id = dup_id;

        UPDATE public.stock_items
           SET active = false, deleted_at = now(), name = '[MERGED] ' || name
         WHERE id = dup_id;

        INSERT INTO public.stock_item_merge_logs
          (company_id, kept_item_id, kept_item_code, kept_item_name, merged_item_id, merged_item_code,
           merged_item_name, snapshot_before, snapshot_after, merged_by_user_id, notes)
        SELECT 13, kept_id, left(kept_code, 50), kept_name, dup_id, left(si.code, 50),
               substr(si.name, 10), '{}'::jsonb,
               jsonb_build_object('repointedLines', jsonb_build_object('po_line_items', to_jsonb(moved))),
               'system:migration-0053',
               'Historical IC-HIST placeholder merged into destination code ' || kept_code
          FROM public.stock_items si WHERE si.id = dup_id;

        merged_ids := merged_ids || dup_id;
        merged := merged + 1;
      END LOOP;

      INSERT INTO public.intercompany_audit_events
        (event_key, source_company_id, event_type, source_reference, payload)
      VALUES (
        'properties-historical-stock-merged:v1:13:' || g.k, 13, 'properties-historical-stock-merged', kept_code,
        jsonb_build_object('keptItemId', kept_id, 'code', kept_code, 'mergedItemIds', to_jsonb(merged_ids),
                           'placeholderCodes', to_jsonb(old_codes), 'existingItem', owner_id IS NOT NULL,
                           'migration', '0053_properties_merge_historical_stock_placeholders'))
      ON CONFLICT (event_key) DO NOTHING;
      groups_done := groups_done + 1;
    EXCEPTION WHEN OTHERS THEN
      skipped := skipped + 1;
      INSERT INTO public.intercompany_audit_events
        (event_key, source_company_id, event_type, source_reference, payload)
      VALUES (
        'properties-historical-stock-merge-skipped:v1:13:' || g.k, 13, 'properties-historical-stock-merge-skipped',
        g.k,
        jsonb_build_object('reason', left(SQLERRM, 500), 'placeholderIds', to_jsonb(g.pids),
                           'migration', '0053_properties_merge_historical_stock_placeholders'))
      ON CONFLICT (event_key) DO NOTHING;
    END;
  END LOOP;

  -- Destination aliases, once every primary code is in place. Primary codes
  -- and existing aliases win; a contested alias is left out.
  FOR r IN
    SELECT h.ocode, h.src, h.eid, si.id AS kept_id, jsonb_array_elements_text(h.oaliases) AS alias
      FROM _ichist h
      JOIN public.stock_items si
        ON si.company_id = 13 AND upper(btrim(si.code)) = upper(h.ocode)
       AND si.active AND si.deleted_at IS NULL
     ORDER BY h.ocode, h.src, h.eid
  LOOP
    al := btrim(r.alias);
    CONTINUE WHEN al = '' OR length(al) > 50;
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.stock_items
                           WHERE company_id = 13 AND upper(btrim(code)) = upper(al));
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.stock_item_code_aliases
                           WHERE company_id = 13 AND upper(btrim(alias_code)) = upper(al));
    INSERT INTO public.stock_item_code_aliases (company_id, stock_item_id, alias_code, description)
    VALUES (13, r.kept_id, al, 'Destination alias (company ' || r.src || ', item ' || r.eid || ')');
    aliases_added := aliases_added + 1;
  END LOOP;

  RAISE NOTICE 'IC-HIST placeholders: % codes fixed, % placeholders merged, % codes skipped, % aliases added',
    groups_done, merged, skipped, aliases_added;
END
$merge$;

ALTER TABLE public.po_line_items ENABLE TRIGGER properties_historical_line_guard;
ALTER TABLE public.po_line_items ENABLE TRIGGER intercompany_legacy_po_line_guard;
ALTER TABLE public.po_line_items ENABLE TRIGGER ic_phase5_canceled_line_lock;
