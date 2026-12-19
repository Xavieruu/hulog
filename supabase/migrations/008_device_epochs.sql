alter table hulog.accounts add column personal_epoch integer not null default 1 check(personal_epoch>0);
grant update(personal_epoch) on hulog.accounts to hulog_api;
alter table hulog.spaces add column rotation_pending boolean not null default false;
grant update(rotation_pending) on hulog.spaces to hulog_api;
create table hulog.revoked_sessions(session_id uuid primary key,user_id uuid not null references hulog.accounts(id));
alter table hulog.revoked_sessions enable row level security;
alter table hulog.revoked_sessions force row level security;
create policy server_access on hulog.revoked_sessions to hulog_api using(true) with check(true);
revoke all on hulog.revoked_sessions from public,anon,authenticated;
grant select,insert on hulog.revoked_sessions to hulog_api;
insert into hulog.revoked_sessions select distinct session_id,user_id from hulog.devices
 where session_id is not null and revoked_at is not null on conflict do nothing;
create index device_sessions on hulog.devices(user_id,session_id);
