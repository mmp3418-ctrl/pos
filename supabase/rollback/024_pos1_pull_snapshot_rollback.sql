BEGIN;

DROP FUNCTION IF EXISTS public.pos1_pull_snapshot();
DROP FUNCTION IF EXISTS public.pos1__table_json(text);

NOTIFY pgrst, 'reload schema';

COMMIT;
