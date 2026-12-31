-- Each company carries its own special rules and partner name. special_rules
-- maps a rule key (shared/companyRules.ts) to on or off; a key that is absent
-- does not apply to the company. A new installation has no companies yet, so it
-- starts without any. Existing companies keep exactly the rules the code tied
-- to their number and type until now.
ALTER TABLE public.companies
  ADD COLUMN special_rules jsonb DEFAULT '{}'::jsonb NOT NULL,
  ADD COLUMN partner_name text,
  ADD COLUMN partner_name_ar text;

ALTER TABLE public.companies
  ADD CONSTRAINT companies_special_rules_object CHECK (jsonb_typeof(special_rules) = 'object');

UPDATE public.companies SET partner_name = 'Hassan', partner_name_ar = 'حسن';

UPDATE public.companies c
   SET special_rules = c.special_rules || seed.rules
  FROM (VALUES
    (1, 'erp', '{"gc_lshi_position": true, "linked_shop_rent": true}'::jsonb),
    (7, 'erp', '{"beira_stock_history": true}'::jsonb),
    (8, 'erp', '{"kinshasa_profit_basis": true, "hidden_correction_voucher": true, "eurogulf_stock_codes": true}'::jsonb),
    (9, 'erp', '{"mali_booked_rent": true}'::jsonb),
    (12, 'factory', '{"factory_payroll_history": true}'::jsonb),
    (13, 'properties', '{"properties_rent_history": true}'::jsonb),
    (17, 'erp', '{"jnah_supplier_history": true, "jnah_goods_credit": true, "debit_note_items": true}'::jsonb),
    (19, 'erp', '{"zambia_profit_bridge": true, "kitwe_calendar_rent": true}'::jsonb)
  ) AS seed(company_id, company_type, rules)
 WHERE c.id = seed.company_id AND c.company_type = seed.company_type;

UPDATE public.companies
   SET special_rules = special_rules || '{"hmd16_waste_codes": true}'::jsonb
 WHERE company_type IN ('factory', 'factory_v2');

-- Golden Coast is recognised by its two capital accounts, as before.
UPDATE public.companies c
   SET special_rules = c.special_rules || '{"golden_coast": true}'::jsonb
 WHERE c.company_type = 'supplier_partner'
   AND (SELECT count(DISTINCT a.sub_type) FROM public.ledger_accounts a
         WHERE a.company_id = c.id AND a.active AND a.deleted_at IS NULL
           AND a.sub_type IN ('gc_partner_capital', 'gc_owner_capital')) = 2;
