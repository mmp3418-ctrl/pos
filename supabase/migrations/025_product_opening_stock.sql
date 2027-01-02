-- POS 1: keep opening stock when flushing a new product.
-- The previous flush sent only payload.fields, so the database defaulted stock to 0.
-- Safe to re-run. Rollback: supabase/rollback/025_product_opening_stock_rollback.sql

BEGIN;

CREATE OR REPLACE FUNCTION public.pos1_flush_outbox(p_jobs jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job jsonb;
  v_results jsonb := '[]'::jsonb;
  v_id text;
  v_kind text;
  v_op text;
  v_key text;
  v_payload jsonb;
  v_fields jsonb;
  v_stock text;
  v_result jsonb;
  v_error text;
BEGIN
  IF p_jobs IS NULL OR jsonb_typeof(p_jobs) <> 'array' THEN
    RAISE EXCEPTION 'دفعة المزامنة غير صالحة';
  END IF;

  IF to_regprocedure('pos_private.sync_actor(boolean)') IS NOT NULL THEN
    PERFORM pos_private.sync_actor(false);
  END IF;

  FOR v_job IN SELECT value FROM jsonb_array_elements(p_jobs)
  LOOP
    v_id := COALESCE(v_job ->> 'id', '');
    v_kind := COALESCE(v_job ->> 'kind', '');
    v_op := COALESCE(v_job ->> 'op', v_kind);
    v_key := COALESCE(NULLIF(v_job ->> 'idempotency_key', ''), v_id);
    v_payload := COALESCE(v_job -> 'payload', '{}'::jsonb);
    v_result := NULL;
    v_error := NULL;

    BEGIN
      IF v_kind = 'sale_complete' OR v_op = 'create_sale_atomic' THEN
        IF to_regprocedure('public.create_sale_atomic(jsonb)') IS NULL THEN
          RAISE EXCEPTION 'create_sale_atomic missing' USING ERRCODE = '42883';
        END IF;
        v_result := public.create_sale_atomic(v_payload || jsonb_build_object('idempotency_key', v_key, 'client_sync_id', v_key));
      ELSIF v_kind = 'sale_refund' OR v_op = 'create_return_atomic' THEN
        IF to_regprocedure('public.create_return_atomic(jsonb)') IS NULL THEN
          RAISE EXCEPTION 'create_return_atomic missing' USING ERRCODE = '42883';
        END IF;
        v_result := public.create_return_atomic(v_payload || jsonb_build_object('id', v_id, 'idempotency_key', v_key, 'client_sync_id', v_key));
      ELSIF v_kind IN ('shift_open', 'shift_close') OR v_op = 'upsert_shift_sync' THEN
        IF to_regprocedure('public.upsert_shift_sync(text, uuid, text, numeric, numeric, text, timestamptz)') IS NULL THEN
          RAISE EXCEPTION 'upsert_shift_sync missing' USING ERRCODE = '42883';
        END IF;
        v_result := public.upsert_shift_sync(
          v_key,
          NULLIF(v_payload ->> 'id', '')::uuid,
          CASE WHEN v_kind = 'shift_close' THEN 'closed' ELSE 'open' END,
          NULLIF(v_payload ->> 'opening_cash', '')::numeric,
          NULLIF(v_payload ->> 'closing_cash', '')::numeric,
          v_payload ->> 'notes',
          COALESCE(NULLIF(v_payload ->> 'closed_at', ''), NULLIF(v_payload ->> 'opened_at', ''))::timestamptz
        );
      ELSIF v_kind IN ('product_create', 'product_update') OR v_op = 'upsert_product_sync' THEN
        IF to_regprocedure('public.upsert_product_sync(jsonb)') IS NULL THEN
          RAISE EXCEPTION 'upsert_product_sync missing' USING ERRCODE = '42883';
        END IF;
        v_fields := COALESCE(v_payload -> 'fields', '{}'::jsonb) || jsonb_build_object('id', COALESCE(v_payload ->> 'id', v_id));
        IF v_kind = 'product_create' THEN
          v_stock := COALESCE(
            NULLIF(v_fields ->> 'stock_qty', ''),
            NULLIF(v_fields ->> 'stock', ''),
            NULLIF(v_fields ->> 'quantity', ''),
            NULLIF(v_payload ->> 'opening_stock', ''),
            NULLIF(v_payload ->> 'stock_qty', '')
          );
          IF v_stock IS NOT NULL THEN
            v_fields := v_fields || jsonb_build_object('stock_qty', v_stock, 'stock', v_stock, 'quantity', v_stock, 'opening_stock', v_stock);
          END IF;
        END IF;
        v_result := public.upsert_product_sync(v_fields);
      ELSIF v_kind IN ('settings_update', 'pinned_update') OR v_op = 'upsert_store_settings_sync' THEN
        IF to_regprocedure('public.upsert_store_settings_sync(jsonb)') IS NULL THEN
          RAISE EXCEPTION 'upsert_store_settings_sync missing' USING ERRCODE = '42883';
        END IF;
        v_result := public.upsert_store_settings_sync(v_payload || jsonb_build_object('id', 'default'));
      ELSIF to_regprocedure('public.sync_operation(text, text, jsonb)') IS NOT NULL THEN
        v_result := public.sync_operation(v_key, v_kind, v_payload || jsonb_build_object('idempotency_key', v_key, 'client_sync_id', v_key));
      ELSE
        RAISE EXCEPTION 'لا توجد دالة مزامنة لهذه العملية' USING ERRCODE = '42883';
      END IF;

      IF v_result IS NOT NULL AND jsonb_typeof(v_result) = 'object' AND COALESCE(v_result ->> 'ok', 'true') = 'false' THEN
        v_error := COALESCE(v_result ->> 'error', 'رفضت قاعدة البيانات هذه العملية.');
      END IF;
    EXCEPTION
      WHEN OTHERS THEN
        v_error := SQLERRM;
        v_result := NULL;
    END;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'id', v_id,
      'ok', v_error IS NULL,
      'error', v_error,
      'result', COALESCE(v_result, '{}'::jsonb)
    ));
  END LOOP;

  RETURN v_results;
END;
$$;

REVOKE ALL ON FUNCTION public.pos1_flush_outbox(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pos1_flush_outbox(jsonb) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
