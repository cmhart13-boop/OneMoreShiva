-- Saved league snapshots belong to the same user as existing ESPN/Sleeper rows.
-- Yahoo refresh credentials remain in secure HttpOnly browser cookies, never in snapshots.
alter table public.user_leagues drop constraint if exists user_leagues_provider_check;
alter table public.user_leagues add constraint user_leagues_provider_check check (provider in ('espn', 'sleeper', 'yahoo'));
alter table public.user_leagues add column if not exists provider_account_id text;
