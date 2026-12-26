alter table hulog.spaces add column archived_at timestamptz;
grant update(owner_id,owner_member,archived_at,trashed_at,purge_at) on hulog.spaces to hulog_api;
create table hulog.successions(
 space uuid primary key references hulog.spaces on delete cascade,
 nominee uuid not null, eligible_at timestamptz not null,
 foreign key(space,nominee) references hulog.memberships(space,id) on delete cascade
);
create table hulog.tombstones(
 space uuid references hulog.spaces on delete cascade, marker uuid,
 deleted_at timestamptz not null default now(),primary key(space,marker)
);
alter table hulog.successions enable row level security;
alter table hulog.tombstones enable row level security;
create policy server_access on hulog.successions to hulog_api using(true) with check(true);
create policy server_access on hulog.tombstones to hulog_api using(true) with check(true);
grant select,insert,delete on hulog.successions,hulog.tombstones to hulog_api;
-- Only the narrowly scoped procedures below can delete ledger rows.
create function hulog.erase_space(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 delete from hulog.join_requests where space=target;
 delete from hulog.invites where space=target;
 delete from hulog.receipts where space=target;
 delete from hulog.policy_events where space=target;
 delete from hulog.events where space=target;
 delete from hulog.shared_recovery where space=target;
 delete from hulog.grants where space=target;
 delete from hulog.memberships where space=target;
 delete from hulog.spaces where id=target;
end $$;
revoke all on function hulog.erase_space(uuid) from public;
create function hulog.purge_due() returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 for target in select id from hulog.spaces where trashed_at is not null and purge_at<=now() order by id for update
 loop perform hulog.erase_space(target); end loop;
end $$;
revoke all on function hulog.purge_due() from public;
grant execute on function hulog.purge_due() to hulog_api;

-- Keep the opaque signing identity for historic signatures after the auth user is gone.
alter table hulog.accounts drop constraint accounts_id_fkey;
create function hulog.erase_account(target uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare s record;
begin
 perform 1 from hulog.accounts where id=target and status='active' for update;
 if not found then return false; end if;
 perform 1 from hulog.spaces where owner_id=target or id in
 (select space from hulog.memberships where user_id=target and left_seq is null) order by id for update;
 if exists(select 1 from hulog.spaces where owner_id=target and kind='shared') then return false; end if;
 for s in select id,kind,head from hulog.spaces where id in
 (select space from hulog.memberships where user_id=target and left_seq is null)
 loop
  if s.kind='personal' then perform hulog.erase_space(s.id);
  else
   update hulog.memberships set left_seq=s.head where space=s.id and user_id=target and left_seq is null;
   update hulog.spaces set epoch=epoch+case when rotation_pending then 0 else 1 end,
    rotation_pending=true,policy_version=policy_version+1 where id=s.id;
  end if;
 end loop;
 delete from hulog.successions where nominee in(select id from hulog.memberships where user_id=target);
 update hulog.invites set revoked_at=now() where created_by in(select id from hulog.memberships where user_id=target);
 delete from hulog.join_requests where user_id=target;
 delete from hulog.shared_recovery where member in(select id from hulog.memberships where user_id=target);
 delete from hulog.grants where member in(select id from hulog.memberships where user_id=target);
 delete from hulog.invite_attempts where user_id=target;
 delete from hulog.challenges where user_id=target;
 delete from hulog.revoked_sessions where user_id=target;
 update hulog.devices set revoked_at=now(),session_id=null where user_id=target;
 update hulog.accounts set status='deleted',deleted_at=now(),recovery_box=decode('00','hex') where id=target;
 delete from auth.sessions where user_id=target;
 delete from auth.users where id=target;
 return true;
end $$;
revoke all on function hulog.erase_account(uuid) from public;
grant execute on function hulog.erase_account(uuid) to hulog_api;

create function hulog.cancel_offer() returns trigger language plpgsql set search_path='' as $$
begin
 delete from hulog.successions where space=new.space and nominee=new.id;
 return new;
end $$;
create trigger cancel_offer after update of left_seq,role on hulog.memberships
 for each row when (new.left_seq is not null or new.role <> 'admin') execute function hulog.cancel_offer();
