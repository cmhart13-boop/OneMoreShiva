-- Run as the database administrator after applying the migration.
-- Every account, message, and status change below is rolled back.
begin;
create temporary table feedback_qa_context (
  user_id uuid, owner_id uuid, request_id uuid, sender_email text, full_message text, receipt jsonb
) on commit drop;
insert into feedback_qa_context
select gen_random_uuid(), (select user_id from public.feedback_owners limit 1), gen_random_uuid(),
  'feedback-qa-' || gen_random_uuid()::text || '@example.invalid',
  E'  This complete message must survive.\nSecond line: tools + layout.\n' || repeat('Long feedback. ', 900) || E'\nFinal line with punctuation: <tag> & "quotes".  ', null;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, aud, role, created_at, updated_at)
select user_id, sender_email, now(), '{"first_name":"Feedback","last_name":"QA"}', '{"provider":"email","providers":["email"]}',
  'authenticated', 'authenticated', now(), now() from feedback_qa_context;
grant select, update on feedback_qa_context to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'email', 'spoofed@example.invalid', 'user_metadata', json_build_object('role','owner'))::text, true) from feedback_qa_context;
do $$
declare
  fixture record;
  first_receipt jsonb;
  retry_receipt jsonb;
  visible_count bigint;
  changed bigint;
begin
  select * into fixture from feedback_qa_context;
  first_receipt := public.submit_feedback(fixture.request_id, array['tools','layout'], fixture.full_message, 'Start / Sit', '/', '{"provider":"espn","leagueId":"test","leagueName":"QA league"}');
  retry_receipt := public.submit_feedback(fixture.request_id, array['layout','tools','tools'], fixture.full_message, 'Start / Sit', '/', '{"provider":"espn","leagueId":"test","leagueName":"QA league"}');
  if first_receipt is distinct from retry_receipt or first_receipt->>'id' is null then raise exception 'Idempotent submission failed'; end if;
  update feedback_qa_context set receipt = first_receipt;
  begin
    perform public.submit_feedback(fixture.request_id, array['tools','layout'], fixture.full_message || 'changed', 'Start / Sit', '/', '{"provider":"espn","leagueId":"test","leagueName":"QA league"}');
    raise exception 'A reused submission ID silently accepted different text';
  exception when unique_violation then null;
  end;
  select count(*) into visible_count from public.feedback_submissions where id = (first_receipt->>'id')::uuid;
  if visible_count <> 0 then raise exception 'A submitter could read the inbox'; end if;
  select count(*) into visible_count from public.feedback_owners;
  if visible_count <> 0 then raise exception 'User metadata granted owner access'; end if;
  update public.feedback_submissions set status = 'archived' where id = (first_receipt->>'id')::uuid;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A non-owner changed inbox status'; end if;
  begin
    update public.feedback_submissions set message = 'rewritten' where id = (first_receipt->>'id')::uuid;
    raise exception 'Content update was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.feedback_owners (user_id) values (fixture.user_id);
    raise exception 'Owner self-promotion was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.feedback_submissions where id = (first_receipt->>'id')::uuid;
    raise exception 'Feedback deletion was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.submit_feedback(gen_random_uuid(), array['unknown'], 'Bad categories', 'Home', '/', '{}');
    raise exception 'Invalid categories were accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_feedback(gen_random_uuid(), array['other'], repeat('x', 20001), 'Home', '/', '{}');
    raise exception 'An over-limit message was accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

-- Owner can open the complete message and change workflow fields, but not originals.
select set_config('request.jwt.claims', json_build_object('sub', owner_id, 'role', 'authenticated')::text, true) from feedback_qa_context;
do $$
declare fixture record; saved public.feedback_submissions%rowtype; changed bigint;
begin
  select * into fixture from feedback_qa_context;
  select * into saved from public.feedback_submissions where id = (fixture.receipt->>'id')::uuid;
  if not found then raise exception 'Owner could not open feedback'; end if;
  if saved.message is distinct from fixture.full_message then raise exception 'Full message was truncated or modified'; end if;
  if saved.sender_email is distinct from fixture.sender_email or saved.sender_name <> 'Feedback QA' then raise exception 'Sender snapshot was not taken from the account'; end if;
  if saved.status <> 'open' or saved.read_at is not null then raise exception 'Incorrect initial inbox state'; end if;
  if (select count(*) from public.feedback_submissions where user_id = fixture.user_id) <> 1 then raise exception 'Retry duplicated the message'; end if;
  update public.feedback_submissions set read_at = now(), status = 'resolved' where id = saved.id;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Owner could not update workflow status'; end if;
  select * into saved from public.feedback_submissions where id = saved.id;
  if saved.read_at is null or saved.status <> 'resolved' then raise exception 'Owner status was not persisted'; end if;
  begin
    update public.feedback_submissions set sender_email = 'spoofed@example.invalid' where id = saved.id;
    raise exception 'Owner could alter original identity';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Anonymous callers cannot read messages or invoke either submission function.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  begin
    perform count(*) from public.feedback_submissions;
    raise exception 'Anonymous feedback read was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.submit_feedback(gen_random_uuid(), array['other'], 'Anonymous message', 'Home', '/', '{}');
    raise exception 'Anonymous feedback write was allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
select 'PASS: feedback persistence, identity, idempotency, owner permissions, immutable originals, validation, and anonymous access; test data rolled back' as result;
