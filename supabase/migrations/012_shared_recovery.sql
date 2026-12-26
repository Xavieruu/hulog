create table hulog.shared_recovery(
 space uuid not null, member uuid not null, epoch integer not null check(epoch>0),
 personal_epoch integer not null check(personal_epoch>0), sealed text not null,
 primary key(space,member,epoch),foreign key(space,member) references hulog.memberships(space,id)
);
revoke all on hulog.shared_recovery from public,anon,authenticated;
grant select,insert on hulog.shared_recovery to hulog_api;
alter table hulog.shared_recovery enable row level security;
alter table hulog.shared_recovery force row level security;
create policy server_access on hulog.shared_recovery to hulog_api using(true) with check(true);
