create table public.flow_library_records (
  user_id uuid not null references auth.users (id) on delete cascade,
  record_key text not null check (octet_length(record_key) <= 2000),
  book_id text not null,
  value jsonb,
  stamp bigint not null check (stamp >= 0),
  mutation uuid not null,
  primary key (user_id, record_key)
);

alter table public.flow_library_records enable row level security;
alter publication supabase_realtime add table public.flow_library_records;
revoke all on public.flow_library_records from public, anon, authenticated;
grant select, insert, update on public.flow_library_records to authenticated;

create policy "Read own library records"
  on public.flow_library_records for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Insert own library records"
  on public.flow_library_records for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own library records"
  on public.flow_library_records for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.flow_write_library_record(
  owner_id uuid, item_key text, item_book_id text, item_value jsonb,
  item_stamp bigint, item_mutation uuid
) returns public.flow_library_records
language plpgsql security invoker set search_path = ''
as $$
declare
  saved public.flow_library_records;
begin
  insert into public.flow_library_records as records
    (user_id, record_key, book_id, value, stamp, mutation)
  values (owner_id, item_key, item_book_id, item_value, item_stamp, item_mutation)
  on conflict on constraint flow_library_records_pkey do update
    set book_id = excluded.book_id, value = excluded.value,
        stamp = excluded.stamp, mutation = excluded.mutation
    where (records.stamp, records.mutation) < (excluded.stamp, excluded.mutation);

  select * into strict saved from public.flow_library_records
    where user_id = owner_id and record_key = item_key;
  return saved;
end;
$$;

revoke all on function public.flow_write_library_record(uuid, text, text, jsonb, bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.flow_write_library_record(uuid, text, text, jsonb, bigint, uuid)
  to authenticated;

insert into storage.buckets (id, name, public)
values ('flow-library', 'flow-library', false);

create policy "Read own book files"
  on storage.objects for select to authenticated
  using (bucket_id = 'flow-library' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Upload own book files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'flow-library' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Replace own book files"
  on storage.objects for update to authenticated
  using (bucket_id = 'flow-library' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'flow-library' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Remove own book files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'flow-library' and (storage.foldername(name))[1] = (select auth.uid())::text);
