-- Install after the requested inbox endpoint is deployed. Reuse the existing authenticated transport.
do $$
declare job_command text;
begin
  select replace(command, '/api/internal/shopping', '/api/internal/requested-shopping-inbox')
  into job_command from cron.job where jobname='bluebird-shopping' and active
    and command like '%/api/internal/shopping%';
  if job_command is null then raise exception 'Existing authenticated Bluebird shopping job required'; end if;
  perform cron.schedule('bluebird-requested-shopping-inbox','*/2 * * * *',job_command);
end $$;
