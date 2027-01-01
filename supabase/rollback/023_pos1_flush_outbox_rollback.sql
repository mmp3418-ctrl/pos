BEGIN;

DROP FUNCTION IF EXISTS public.pos1_flush_outbox(jsonb);

NOTIFY pgrst, 'reload schema';

COMMIT;
