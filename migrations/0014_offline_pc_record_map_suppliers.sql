-- 0014_offline_pc_record_map_suppliers.sql
--
-- Full offline mode (Phase C3). Suppliers created offline on a PC get local
-- ids (at or above 1000000000) like its customers. When the cloud creates its
-- own supplier for such an entry it records which cloud supplier the local id
-- became in factory_edge_pc_record_map, so later entries from that PC naming
-- it are translated (server/edge/phase9PcRecordMap.mjs). This widens the
-- table's record_type check to allow 'supplier'.
--
-- Only the check constraint changes: no row is read or changed, and every row
-- already allowed stays allowed.

ALTER TABLE factory_edge_pc_record_map DROP CONSTRAINT IF EXISTS factory_edge_pc_record_map_type_check;
ALTER TABLE factory_edge_pc_record_map
  ADD CONSTRAINT factory_edge_pc_record_map_type_check
  CHECK (record_type IN ('customer', 'ledger_account', 'supplier'));
