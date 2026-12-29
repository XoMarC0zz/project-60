-- Project 60 cloud sync. Run once in the new Supabase project:
-- SQL Editor > New query > paste all of this > Run.
-- It makes one table (one row per person: their whole training log) and one
-- private photo bucket. Row-level security means a signed-in person can only
-- ever read or change their own row and their own photos.

create table if not exists public.p60_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.p60_state enable row level security;

drop policy if exists "p60 own row select" on public.p60_state;
drop policy if exists "p60 own row insert" on public.p60_state;
drop policy if exists "p60 own row update" on public.p60_state;
create policy "p60 own row select" on public.p60_state for select to authenticated using (user_id = auth.uid());
create policy "p60 own row insert" on public.p60_state for insert to authenticated with check (user_id = auth.uid());
create policy "p60 own row update" on public.p60_state for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

insert into storage.buckets (id, name, public) values ('p60-photos', 'p60-photos', false) on conflict (id) do nothing;

drop policy if exists "p60 own photos select" on storage.objects;
drop policy if exists "p60 own photos insert" on storage.objects;
drop policy if exists "p60 own photos update" on storage.objects;
drop policy if exists "p60 own photos delete" on storage.objects;
create policy "p60 own photos select" on storage.objects for select to authenticated
  using (bucket_id = 'p60-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "p60 own photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'p60-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "p60 own photos update" on storage.objects for update to authenticated
  using (bucket_id = 'p60-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "p60 own photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'p60-photos' and (storage.foldername(name))[1] = auth.uid()::text);
