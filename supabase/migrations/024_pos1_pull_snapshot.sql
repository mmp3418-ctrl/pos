-- Cross-device snapshot for POS 1. Reads whole rows so missing columns such as
-- updated_at cannot break hydration. Safe to re-run.
-- Rollback: supabase/rollback/024_pos1_pull_snapshot_rollback.sql

BEGIN;

CREATE OR REPLACE FUNCTION public.pos1__table_json(p_table text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF p_table IS NULL OR to_regclass('public.' || p_table) IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  EXECUTE format('SELECT COALESCE(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) FROM public.%I t', p_table)
    INTO v_rows;
  RETURN COALESCE(v_rows, '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.pos1_pull_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_refunds jsonb;
  v_refund_items jsonb;
  v_debts jsonb;
BEGIN
  IF to_regprocedure('pos_private.sync_actor(boolean)') IS NOT NULL THEN
    PERFORM pos_private.sync_actor(false);
  END IF;

  v_refunds := CASE
    WHEN to_regclass('public.sale_refunds') IS NOT NULL THEN public.pos1__table_json('sale_refunds')
    ELSE public.pos1__table_json('returns')
  END;
  v_refund_items := CASE
    WHEN to_regclass('public.sale_refund_items') IS NOT NULL THEN public.pos1__table_json('sale_refund_items')
    ELSE public.pos1__table_json('return_items')
  END;
  v_debts := CASE
    WHEN to_regclass('public.customers') IS NOT NULL THEN public.pos1__table_json('customers')
    ELSE public.pos1__table_json('debts')
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'products', public.pos1__table_json('products'),
    'categories', public.pos1__table_json('categories'),
    'sales', public.pos1__table_json('sales'),
    'sale_items', public.pos1__table_json('sale_items'),
    'shifts', public.pos1__table_json('shifts'),
    'sale_refunds', v_refunds,
    'sale_refund_items', v_refund_items,
    'returns', v_refunds,
    'return_items', v_refund_items,
    'customers', v_debts,
    'debts', v_debts,
    'payments', public.pos1__table_json('payments'),
    'expenses', public.pos1__table_json('expenses'),
    'stock_movements', public.pos1__table_json('stock_movements'),
    'suppliers', public.pos1__table_json('suppliers'),
    'purchases', public.pos1__table_json('purchases'),
    'store_settings', public.pos1__table_json('store_settings'),
    'sync_archive', public.pos1__table_json('sync_archive')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.pos1__table_json(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pos1_pull_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pos1_pull_snapshot() TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
