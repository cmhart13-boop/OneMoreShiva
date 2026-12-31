-- Feedback is submitted by authenticated accounts and read only by the established app owner.
-- The immutable sender/content snapshot intentionally survives deletion of a sender's account.
create schema if not exists feedback_private;

create table public.feedback_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.feedback_owners enable row level security;
revoke all on public.feedback_owners from public, anon, authenticated;
grant select on public.feedback_owners to authenticated;
create policy feedback_owner_membership on public.feedback_owners
  for select to authenticated using (user_id = (select auth.uid()));

-- Resolve the existing, confirmed owner at migration time; no client can grant this membership.
insert into public.feedback_owners (user_id)
select id from auth.users where lower(email) = 'cmhart13@gmail.com' and email_confirmed_at is not null;
do $$ begin
  if not exists (select 1 from public.feedback_owners) then
    raise exception 'The confirmed Shiva owner account must exist before enabling the inbox';
  end if;
end $$;

create table public.feedback_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  client_request_id uuid not null,
  sender_name text not null check (char_length(sender_name) between 1 and 300),
  sender_email text not null check (char_length(sender_email) between 3 and 320),
  categories text[] not null check (
    cardinality(categories) between 1 and 8 and
    categories <@ array['tools','features','layout','colors','flow','bugs','leagues','other']::text[] and
    array_position(categories, null) is null
  ),
  message text not null check (char_length(message) between 1 and 20000 and message ~ '[^[:space:]]'),
  page_name text not null check (char_length(page_name) between 1 and 120),
  page_path text not null check (char_length(page_path) between 1 and 300 and page_path like '/%'),
  league_context jsonb not null default '{}'::jsonb check (jsonb_typeof(league_context) = 'object' and octet_length(league_context::text) <= 3000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  status text not null default 'open' check (status in ('open','in_review','resolved','archived')),
  updated_at timestamptz not null default now(),
  unique (user_id, client_request_id)
);
alter table public.feedback_submissions enable row level security;
revoke all on public.feedback_submissions from public, anon, authenticated;
grant select on public.feedback_submissions to authenticated;
grant update (read_at, status) on public.feedback_submissions to authenticated;

create policy feedback_owner_read on public.feedback_submissions for select to authenticated
  using (exists (select 1 from public.feedback_owners where user_id = (select auth.uid())));
create policy feedback_owner_update on public.feedback_submissions for update to authenticated
  using (exists (select 1 from public.feedback_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.feedback_owners where user_id = (select auth.uid())));

create index feedback_submissions_inbox on public.feedback_submissions (created_at desc, id desc);
create index feedback_submissions_status on public.feedback_submissions (status, created_at desc);
create index feedback_submissions_unread on public.feedback_submissions (created_at desc) where read_at is null and status <> 'archived';
create index feedback_submissions_categories on public.feedback_submissions using gin (categories);
create index feedback_submissions_user_created on public.feedback_submissions (user_id, created_at desc);

create function feedback_private.feedback_touch_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function feedback_private.feedback_touch_updated_at() from public, anon, authenticated;
create trigger feedback_touch_updated_at before update on public.feedback_submissions
for each row execute function feedback_private.feedback_touch_updated_at();

-- A narrow, private definer is required to snapshot auth.users without exposing that table,
-- write content without granting INSERT to clients, and return a receipt without inbox SELECT.
-- It accepts no sender or owner fields and verifies the caller before accessing any data.
create function feedback_private.submit_feedback(
  p_client_request_id uuid, p_categories text[], p_message text,
  p_page_name text, p_page_path text, p_league_context jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_metadata jsonb;
  v_name text;
  v_categories text[];
  v_context jsonb := coalesce(p_league_context, '{}'::jsonb);
  v_existing public.feedback_submissions%rowtype;
  v_id uuid;
  v_created_at timestamptz;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Sign in required'; end if;
  select email, raw_user_meta_data into v_email, v_metadata from auth.users
    where id = v_user_id and email_confirmed_at is not null and coalesce(is_anonymous, false) = false;
  if v_email is null or v_email = '' then raise exception using errcode = '42501', message = 'A confirmed account is required'; end if;
  v_name := btrim(concat_ws(' ',
    coalesce(nullif(btrim(v_metadata->>'first_name'), ''), nullif(btrim(v_metadata->>'firstName'), '')),
    coalesce(nullif(btrim(v_metadata->>'last_name'), ''), nullif(btrim(v_metadata->>'lastName'), ''))));
  v_name := coalesce(nullif(v_name, ''), nullif(btrim(v_metadata->>'full_name'), ''), nullif(btrim(v_metadata->>'name'), ''));
  if v_name is null or char_length(v_name) > 300 then
    raise exception using errcode = 'P0400', message = 'Add your name to your account before submitting feedback';
  end if;
  if p_client_request_id is null or coalesce(cardinality(p_categories), 0) not between 1 and 8
    or not (p_categories <@ array['tools','features','layout','colors','flow','bugs','leagues','other']::text[])
    or array_position(p_categories, null) is not null
    or p_message is null or char_length(p_message) not between 1 and 20000 or p_message !~ '[^[:space:]]'
    or p_page_name is null or char_length(p_page_name) not between 1 and 120
    or p_page_path is null or char_length(p_page_path) not between 1 and 300
    or p_page_path not like '/%' or p_page_path like '//%' or p_page_path ~ '[[:cntrl:]?#]' or strpos(p_page_path, chr(92)) > 0
    or jsonb_typeof(v_context) <> 'object' or octet_length(v_context::text) > 3000 then
    raise exception using errcode = '22023', message = 'Invalid feedback submission';
  end if;
  if exists (select 1 from jsonb_each(v_context) as context(key, value)
    where key not in ('provider','leagueId','leagueName') or jsonb_typeof(value) <> 'string' or char_length(value #>> '{}') > 200) then
    raise exception using errcode = '22023', message = 'Invalid feedback context';
  end if;
  select array_agg(distinct category order by category) into v_categories from unnest(p_categories) as category;
  -- Serialize each sender's writes so simultaneous retries cannot create duplicate receipts.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  select * into v_existing from public.feedback_submissions
    where user_id = v_user_id and client_request_id = p_client_request_id;
  if found then
    if v_existing.categories is distinct from v_categories or v_existing.message is distinct from p_message
      or v_existing.page_name is distinct from p_page_name or v_existing.page_path is distinct from p_page_path
      or v_existing.league_context is distinct from v_context then
      raise exception using errcode = '23505', message = 'Submission ID was already used for different feedback';
    end if;
    return jsonb_build_object('id', v_existing.id, 'createdAt', v_existing.created_at);
  end if;
  if (select count(*) from public.feedback_submissions where user_id = v_user_id and created_at > now() - interval '10 minutes') >= 12
    or (select count(*) from public.feedback_submissions where user_id = v_user_id and created_at > now() - interval '1 day') >= 100 then
    raise exception using errcode = 'P0429', message = 'Please wait before sending more feedback';
  end if;
  insert into public.feedback_submissions (user_id, client_request_id, sender_name, sender_email, categories, message, page_name, page_path, league_context)
  values (v_user_id, p_client_request_id, v_name, v_email, v_categories, p_message, p_page_name, p_page_path, v_context)
  returning id, created_at into v_id, v_created_at;
  return jsonb_build_object('id', v_id, 'createdAt', v_created_at);
end;
$$;
revoke all on function feedback_private.submit_feedback(uuid, text[], text, text, text, jsonb) from public, anon, authenticated;
grant usage on schema feedback_private to authenticated;
grant execute on function feedback_private.submit_feedback(uuid, text[], text, text, text, jsonb) to authenticated;

-- Only this invoker wrapper is exposed through PostgREST. All authorization remains inside
-- the private function as well, and anonymous callers cannot execute either function.
create function public.submit_feedback(
  p_client_request_id uuid, p_categories text[], p_message text,
  p_page_name text, p_page_path text, p_league_context jsonb default '{}'::jsonb
) returns jsonb language sql security invoker set search_path = '' as $$
  select feedback_private.submit_feedback(p_client_request_id, p_categories, p_message, p_page_name, p_page_path, p_league_context);
$$;
revoke all on function public.submit_feedback(uuid, text[], text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_feedback(uuid, text[], text, text, text, jsonb) to authenticated;

comment on table public.feedback_submissions is 'Full, immutable user feedback; only feedback_owners may read or change workflow status. Sender snapshots remain after account deletion.';
notify pgrst, 'reload schema';
