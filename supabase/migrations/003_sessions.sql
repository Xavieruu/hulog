create view hulog.live_sessions with (security_barrier=true) as
 select id,user_id,created_at from auth.sessions where not_after is null or not_after>now();
revoke all on hulog.live_sessions from public,anon,authenticated;
grant select on hulog.live_sessions to hulog_api;
create table hulog.challenges (
 nonce uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
 session_id uuid not null, expires_at timestamptz not null default now()+interval '90 seconds'
);
create index challenge_expiry on hulog.challenges(expires_at);
alter table hulog.challenges enable row level security;
alter table hulog.challenges force row level security;
create policy server_access on hulog.challenges to hulog_api using(true) with check(true);
grant select,insert,delete on hulog.challenges to hulog_api;
alter table hulog.devices add column session_id uuid;
