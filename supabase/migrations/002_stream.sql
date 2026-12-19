create table hulog.events (
 space uuid not null, seq bigint not null check(seq>0), event uuid not null unique,
 device uuid not null references hulog.devices(id), actor uuid not null,
 epoch int not null check(epoch>0), policy_version int not null check(policy_version>0),
 base_head bigint not null check(base_head=seq-1),
 nonce bytea not null check(octet_length(nonce)=24),
 ciphertext bytea not null check(octet_length(ciphertext) between 16 and 65536),
 signature bytea not null check(octet_length(signature)=64),
 digest bytea not null check(octet_length(digest)=32), received_at timestamptz not null default now(),
 primary key(space,seq),unique(space,epoch,nonce),foreign key(space,actor) references hulog.memberships(space,id)
);
create table hulog.policy_events (
 space uuid not null,seq bigint not null,member uuid not null,device uuid not null references hulog.devices(id),
 policy_version int not null, effective_role text not null,signed_action bytea not null,
 primary key(space,seq,member),foreign key(space,member) references hulog.memberships(space,id)
);
create table hulog.receipts (
 device uuid not null references hulog.devices(id),request_id uuid not null,request_digest bytea not null check(octet_length(request_digest)=32),
 space uuid not null,seq bigint not null,response_code int not null,
 primary key(device,request_id),foreign key(space,seq) references hulog.events(space,seq)
);
revoke all on all tables in schema hulog from public,anon,authenticated;
grant select(id,status) on hulog.accounts to authenticated;
grant select,insert on all tables in schema hulog to hulog_api;
grant update(recovery_box,version,status,deleted_at) on hulog.accounts to hulog_api;
grant update(last_seen,revoked_at) on hulog.devices to hulog_api;
grant update(head,epoch,policy_version) on hulog.spaces to hulog_api;
do $$
declare t text;
begin
 foreach t in array array['accounts','devices','spaces','memberships','grants','events','policy_events','receipts'] loop
 execute format('alter table hulog.%I enable row level security',t);
 execute format('alter table hulog.%I force row level security',t);
 execute format('create policy server_access on hulog.%I to hulog_api using (true) with check (true)',t);
 end loop;
end $$;
create policy self_read on hulog.accounts for select to authenticated using (id=(select auth.uid()));
