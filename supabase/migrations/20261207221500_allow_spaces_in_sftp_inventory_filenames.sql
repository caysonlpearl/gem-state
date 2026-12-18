-- DealerOn includes the dealership name, including spaces, in its CSV filenames.
DO $migration$
DECLARE
  delivery_function text := pg_get_functiondef(
    'public.apply_sftp_inventory_delivery(uuid,text,text,timestamptz,jsonb)'::regprocedure
  );
  old_check constant text := $check$_filename !~ '^[A-Za-z0-9_.-]+\.csv$'$check$;
  new_check constant text := $check$_filename !~ '^[A-Za-z0-9_. -]+\.csv$'$check$;
BEGIN
  IF strpos(delivery_function, old_check) > 0 THEN
    EXECUTE replace(delivery_function, old_check, new_check);
  ELSIF strpos(delivery_function, new_check) = 0 THEN
    RAISE EXCEPTION 'Unrecognized SFTP filename validation';
  END IF;
END
$migration$;
