-- Repair existing installations as well as fresh databases.
revoke all privileges on hulog.memberships,hulog.spaces,hulog.invites,hulog.join_requests from hulog_api;
grant select,insert on hulog.memberships,hulog.spaces,hulog.invites,hulog.join_requests to hulog_api;
grant update(head,epoch,policy_version) on hulog.spaces to hulog_api;
grant update(revoked_at,used_at) on hulog.invites to hulog_api;
grant update(status,decided_at,decided_by) on hulog.join_requests to hulog_api;
revoke all on hulog.invites,hulog.join_requests from public,anon,authenticated;
alter table hulog.invites enable row level security;
alter table hulog.invites force row level security;
alter table hulog.join_requests enable row level security;
alter table hulog.join_requests force row level security;
create policy server_access on hulog.invites to hulog_api using(true) with check(true);
create policy server_access on hulog.join_requests to hulog_api using(true) with check(true);
