begin;

-- The public listing route checks publication before returning these bytes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dealer-card-covers', 'dealer-card-covers', false, 131072, array['image/jpeg'])
on conflict (id) do nothing;

commit;
