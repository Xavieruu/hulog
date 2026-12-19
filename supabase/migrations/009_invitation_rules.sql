-- Stable local pepper, inaccessible to client roles. Replace old unkeyed codes.
create table hulog.invite_secret (
 singleton boolean primary key check(singleton),
 secret text not null
);
insert into hulog.invite_secret values(true,gen_random_uuid()::text||gen_random_uuid()::text);
revoke all on hulog.invite_secret from public,anon,authenticated;
grant select on hulog.invite_secret to hulog_api;
alter table hulog.invite_secret enable row level security;
alter table hulog.invite_secret force row level security;
create policy server_read on hulog.invite_secret for select to hulog_api using(true);
set local role hulog_api;
update hulog.invites set revoked_at=now() where revoked_at is null and used_at is null;
update hulog.join_requests set status='expired' where status='pending';
reset role;
grant update(role,color_slot) on hulog.memberships to hulog_api;
create unique index one_approval_per_invite on hulog.join_requests(invite)
 where status='accepted';
create table hulog.invite_attempts(
 user_id uuid not null references hulog.accounts(id),ip_hash text not null,
 attempted_at timestamptz not null default clock_timestamp()
);
create index invite_attempt_time on hulog.invite_attempts(attempted_at);
alter table hulog.invite_attempts enable row level security;
alter table hulog.invite_attempts force row level security;
create policy server_access on hulog.invite_attempts to hulog_api using(true) with check(true);
revoke all on hulog.invite_attempts from public,anon,authenticated;
grant select,insert,delete on hulog.invite_attempts to hulog_api;
