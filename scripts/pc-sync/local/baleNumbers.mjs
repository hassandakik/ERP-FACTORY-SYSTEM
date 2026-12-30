// Bale label numbers this PC gives out while offline.
//
// A label is printed at once and stuck on the bale, so its number can never
// change later. The cloud's next numbers may be used by someone else meanwhile,
// so a PC takes its numbers from ranges of its own: nine digits (the cloud's own
// have six), 10,000 per range, picked from this PC's device id. The entry carries
// the numbers it used and the cloud keeps them (server/services/factory/baleNumbers.ts).
export const BALE_NUMBERS_SQL = `
CREATE TABLE IF NOT EXISTS pc_local.bale_numbers (
  id integer PRIMARY KEY CHECK (id = 1),
  ranges integer NOT NULL,
  first_number integer NOT NULL,
  used integer NOT NULL
);

CREATE OR REPLACE FUNCTION pc_local.take_bale_numbers(wanted integer)
RETURNS integer
LANGUAGE plpgsql
AS $pc_local$
DECLARE
  held pc_local.bale_numbers;
BEGIN
  IF wanted < 1 OR wanted > 10000 THEN
    RAISE EXCEPTION 'pc_local.take_bale_numbers: % at once', wanted;
  END IF;
  INSERT INTO pc_local.bale_numbers VALUES (1, 0, 0, 10000) ON CONFLICT (id) DO NOTHING;
  SELECT * INTO held FROM pc_local.bale_numbers WHERE id = 1 FOR UPDATE;
  IF held.used + wanted > 10000 THEN
    held.ranges := held.ranges + 1;
    held.used := 0;
    SELECT 100000000 + 10000 * (('x' || left(md5(s.device_id::text || ':' || held.ranges), 7))::bit(28)::integer % 90000)
      INTO held.first_number FROM pc_local.state s WHERE s.id = 1;
  END IF;
  UPDATE pc_local.bale_numbers
     SET ranges = held.ranges, first_number = held.first_number, used = held.used + wanted WHERE id = 1;
  RETURN held.first_number + held.used;
END
$pc_local$;
`;
