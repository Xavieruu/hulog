create table hulog.push_tokens(
 device uuid primary key references hulog.devices on delete cascade,
 provider text not null check(provider in ('fcm','web')),token text unique not null
);
create table hulog.inbox(
 id uuid primary key default gen_random_uuid(),recipient uuid references hulog.accounts,
 space uuid references hulog.spaces on delete cascade, kind text not null,
 created_at timestamptz default now(),read_at timestamptz
);
create index inbox_recent on hulog.inbox(recipient,created_at desc);
create table hulog.delivery(
 hint uuid references hulog.inbox on delete cascade,
 device uuid references hulog.push_tokens on delete cascade,
 due timestamptz default now(),attempts int default 0,primary key(hint,device)
);
create table hulog.feedback(
 id uuid primary key default gen_random_uuid(),category text,body text,contact text,diagnostics text,created_at timestamptz default now()
);
do $$
declare t text;
begin
 foreach t in array array['push_tokens','inbox','delivery','feedback'] loop
 execute format('alter table hulog.%I enable row level security',t);
 execute format('create policy server_access on hulog.%I to hulog_api using (true) with check (true)',t);
 end loop;
end $$;
grant select,insert,update,delete on hulog.push_tokens,hulog.inbox,hulog.delivery to hulog_api;
grant insert,delete,select(created_at) on hulog.feedback to hulog_api;
create function hulog.enqueue_hint() returns trigger language plpgsql set search_path='' as $$
begin
 insert into hulog.delivery(hint,device) select new.id,d.id from hulog.devices d
 join hulog.push_tokens t on t.device=d.id where d.user_id=new.recipient and d.revoked_at is null;
 return new;
end $$;
create trigger enqueue_hint after insert on hulog.inbox for each row execute function hulog.enqueue_hint();
create function hulog.notice() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='successions' then
 insert into hulog.inbox(recipient,space,kind) select user_id,new.space,'ownership' from hulog.memberships where id=new.nominee;
 elsif tg_table_name='events' then
 insert into hulog.inbox(recipient,space,kind) select m.user_id,new.space,'activity'
 from hulog.memberships m join hulog.spaces s on s.id=m.space where m.space=new.space and s.kind='shared'
 and m.left_seq is null and m.id<>new.actor and not exists(select 1 from hulog.inbox i
 where i.recipient=m.user_id and i.space=m.space and i.kind='activity' and i.read_at is null and i.created_at>now()-interval '5 minutes');
 elsif tg_table_name='join_requests' then
 if tg_op='INSERT' then
 insert into hulog.inbox(recipient,space,kind) select user_id,new.space,'approval' from hulog.memberships
 where space=new.space and left_seq is null and role in ('owner','admin');
 else
 insert into hulog.inbox(recipient,kind) values(new.user_id,'decision');
 end if;
 elsif tg_table_name='devices' then
 delete from hulog.push_tokens where device=new.id;
 insert into hulog.inbox(recipient,kind) values(new.user_id,'security');
 elsif tg_table_name='accounts' then
 delete from hulog.inbox where recipient=new.id;
 end if;
 return new;
end $$;
create trigger offer_notice after insert on hulog.successions for each row execute function hulog.notice();
create trigger shared_notice after insert on hulog.events for each row execute function hulog.notice();
create trigger request_notice after insert or update of status on hulog.join_requests for each row execute function hulog.notice();
create trigger device_notice after update of revoked_at on hulog.devices for each row when(new.revoked_at is not null) execute function hulog.notice();
create trigger erase_inbox after update of deleted_at on hulog.accounts for each row when(new.deleted_at is not null) execute function hulog.notice();
