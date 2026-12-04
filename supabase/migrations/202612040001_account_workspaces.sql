create table public.account_workspaces (
  owner_id uuid not null references auth.users(id) on delete cascade,
  workspace_id text not null check (workspace_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  revision integer not null default 0 check (revision >= 0),
  importing boolean not null default false,
  snapshot jsonb not null check (octet_length(snapshot::text) <= 1048576),
  updated_at timestamptz not null default now(),
  primary key (owner_id, workspace_id)
);

create table public.account_evidence_slots (
  owner_id uuid not null,
  workspace_id text not null,
  evidence_id text not null check (evidence_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  removing boolean not null default false,
  primary key (owner_id, workspace_id, evidence_id),
  foreign key (owner_id, workspace_id)
    references public.account_workspaces(owner_id, workspace_id) on delete cascade
);

alter table public.account_workspaces enable row level security;
alter table public.account_evidence_slots enable row level security;
revoke all on public.account_workspaces, public.account_evidence_slots from anon, authenticated;
grant select on public.account_workspaces, public.account_evidence_slots to authenticated;
create policy account_workspaces_read on public.account_workspaces
  for select to authenticated using (owner_id = (select auth.uid()));
create policy account_evidence_slots_read on public.account_evidence_slots
  for select to authenticated using (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('claimpilot-evidence', 'claimpilot-evidence', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png']);

create policy claimpilot_evidence_read on storage.objects for select to authenticated
  using (bucket_id = 'claimpilot-evidence' and split_part(name, '/', 1) = (select auth.uid())::text);

create policy claimpilot_evidence_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'claimpilot-evidence' and exists (
    select 1 from public.account_evidence_slots s
    where s.owner_id = (select auth.uid())
      and not s.removing
      and name = s.owner_id::text || '/' || s.workspace_id || '/' || s.evidence_id
  ));

create policy claimpilot_evidence_delete on storage.objects for delete to authenticated
  using (bucket_id = 'claimpilot-evidence'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and exists (
      select 1 from public.account_evidence_slots s
      where s.owner_id = (select auth.uid()) and s.removing
        and name = s.owner_id::text || '/' || s.workspace_id || '/' || s.evidence_id
    ));

create function public.claimpilot_create_workspace(p_id text, p_snapshot jsonb, p_importing boolean)
returns public.account_workspaces
language plpgsql security definer set search_path = ''
as $$
declare
  user_id uuid := auth.uid();
  row_data public.account_workspaces;
begin
  if user_id is null then raise exception 'Sign in to save to your account'; end if;
  if (p_snapshot #>> '{store,id}') is distinct from p_id
    or (p_snapshot #> '{store,isDemo}') is distinct from 'false'::jsonb
    or (p_snapshot->'files') is distinct from '[]'::jsonb then
    raise exception 'Invalid new workspace';
  end if;
  perform pg_advisory_xact_lock(2026120401);
  select * into row_data from public.account_workspaces
    where owner_id = user_id and workspace_id = p_id;
  if found then
    if p_importing and row_data.importing then return row_data; end if;
    raise exception 'This workspace already exists in your account';
  end if;
  if (select count(*) from public.account_workspaces) >= 60
    or (select count(*) from public.account_workspaces where owner_id = user_id) >= 5 then
    raise exception 'The free pilot workspace limit has been reached';
  end if;
  insert into public.account_workspaces (owner_id, workspace_id, snapshot, importing)
    values (user_id, p_id, p_snapshot, p_importing)
    returning * into row_data;
  return row_data;
end;
$$;

create function public.claimpilot_reserve_evidence(p_id text, p_file text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare user_id uuid := auth.uid();
begin
  if user_id is null or not exists (
    select 1 from public.account_workspaces where owner_id = user_id and workspace_id = p_id
  ) then raise exception 'Workspace unavailable'; end if;
  perform pg_advisory_xact_lock(2026120402);
  if exists (select 1 from public.account_evidence_slots
    where owner_id = user_id and workspace_id = p_id and evidence_id = p_file) then return; end if;
  -- Reserve the full per-file allowance even if a client reports a smaller file.
  if (select count(*) from public.account_evidence_slots) >= 75
    or (select count(*) from public.account_evidence_slots where owner_id = user_id) >= 15 then
    raise exception 'The free pilot attachment limit has been reached';
  end if;
  insert into public.account_evidence_slots (owner_id, workspace_id, evidence_id)
    values (user_id, p_id, p_file);
end;
$$;

create function public.claimpilot_retire_evidence(p_id text, p_file text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare user_id uuid := auth.uid();
begin
  perform pg_advisory_xact_lock(2026120402);
  if exists (select 1 from public.account_workspaces w,
      jsonb_array_elements(w.snapshot->'files') f
    where w.owner_id = user_id and w.workspace_id = p_id and f->>'id' = p_file) then
    raise exception 'This attachment is still part of the workspace';
  end if;
  update public.account_evidence_slots set removing = true
    where owner_id = user_id and workspace_id = p_id and evidence_id = p_file;
end;
$$;

create function public.claimpilot_release_evidence(p_id text, p_file text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare user_id uuid := auth.uid();
begin
  perform pg_advisory_xact_lock(2026120402);
  if exists (select 1 from storage.objects where bucket_id = 'claimpilot-evidence'
    and name = user_id::text || '/' || p_id || '/' || p_file) then
    raise exception 'Remove the stored attachment before releasing its slot';
  end if;
  delete from public.account_evidence_slots
    where owner_id = user_id and workspace_id = p_id and evidence_id = p_file;
end;
$$;

create function public.claimpilot_save_workspace(p_id text, p_expected integer, p_snapshot jsonb)
returns public.account_workspaces
language plpgsql security definer set search_path = ''
as $$
declare
  user_id uuid := auth.uid();
  row_data public.account_workspaces;
  previous_files jsonb;
begin
  if user_id is null then raise exception 'Sign in to save to your account'; end if;
  if (p_snapshot #>> '{store,id}') is distinct from p_id
    or (p_snapshot #> '{store,isDemo}') is distinct from 'false'::jsonb
    or jsonb_typeof(p_snapshot->'files') is distinct from 'array' then
    raise exception 'Invalid workspace data';
  end if;
  perform pg_advisory_xact_lock(2026120402);
  select snapshot->'files' into previous_files from public.account_workspaces
    where owner_id = user_id and workspace_id = p_id and revision = p_expected for update;
  if not found then raise exception 'Workspace changed. Reload it and review before retrying'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_snapshot->'files') f
    where not exists (
      select 1 from public.account_evidence_slots s join storage.objects o
        on o.bucket_id = 'claimpilot-evidence'
        and o.name = s.owner_id::text || '/' || s.workspace_id || '/' || s.evidence_id
      where s.owner_id = user_id and s.workspace_id = p_id and s.evidence_id = f->>'id'
        and not s.removing
        and o.metadata->>'size' = f->>'sizeBytes'
    )
  ) then raise exception 'Complete the evidence upload before saving'; end if;
  update public.account_workspaces
    set snapshot = p_snapshot, revision = revision + 1, importing = false, updated_at = now()
    where owner_id = user_id and workspace_id = p_id and revision = p_expected
    returning * into row_data;
  update public.account_evidence_slots s set removing = true
    where s.owner_id = user_id and s.workspace_id = p_id
      and exists (select 1 from jsonb_array_elements(previous_files) f where f->>'id' = s.evidence_id)
      and not exists (select 1 from jsonb_array_elements(p_snapshot->'files') f where f->>'id' = s.evidence_id);
  return row_data;
end;
$$;

create function public.claimpilot_delete_workspace(p_id text, p_expected integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(2026120402);
  delete from public.account_workspaces w
    where w.owner_id = auth.uid() and w.workspace_id = p_id and w.revision = p_expected
      and not exists (select 1 from public.account_evidence_slots s
        where s.owner_id = w.owner_id and s.workspace_id = w.workspace_id);
  if not found then raise exception 'Workspace changed or still has files to remove'; end if;
end;
$$;

revoke execute on function
  public.claimpilot_create_workspace(text,jsonb,boolean),
  public.claimpilot_reserve_evidence(text,text),
  public.claimpilot_retire_evidence(text,text),
  public.claimpilot_release_evidence(text,text),
  public.claimpilot_save_workspace(text,integer,jsonb),
  public.claimpilot_delete_workspace(text,integer)
  from public, anon;
grant execute on function
  public.claimpilot_create_workspace(text,jsonb,boolean),
  public.claimpilot_reserve_evidence(text,text),
  public.claimpilot_retire_evidence(text,text),
  public.claimpilot_release_evidence(text,text),
  public.claimpilot_save_workspace(text,integer,jsonb),
  public.claimpilot_delete_workspace(text,integer)
  to authenticated;
