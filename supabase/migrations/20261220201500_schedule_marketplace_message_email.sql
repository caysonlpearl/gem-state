-- Use the existing authenticated HTTP scheduler used by the production site.
do $$
declare job_command text;
begin
  select replace(command, '/api/internal/dealer-inquiries', '/api/internal/marketplace-message-email')
    into job_command from cron.job
    where jobname = 'bluebird-dealer-inquiry-notifications' and active
      and command like '%/api/internal/dealer-inquiries%';
  if job_command is null then
    raise exception 'Existing authenticated Bluebird schedule required';
  end if;
  perform cron.schedule('bluebird-marketplace-message-email', '*/2 * * * *', job_command);
end $$;
