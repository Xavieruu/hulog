create schema hulog;
create role hulog_api nologin noinherit;
revoke all on schema hulog from public, anon, authenticated;
grant usage on schema hulog to authenticated,hulog_api;

create table hulog.accounts (
 id uuid primary key references auth.users(id),
 root_public bytea not null check(octet_length(root_public)=32),
 recovery_box bytea not null check(octet_length(recovery_box) between 1 and 4096),
 version integer not null default 1 check(version>0),
 status text not null default 'active' check(status in ('active','locked','deleted')),
 deleted_at timestamptz
);
create table hulog.devices (
 id uuid primary key, user_id uuid not null references hulog.accounts(id),
 signing_public bytea not null unique check(octet_length(signing_public)=32),
 box_public bytea not null check(octet_length(box_public)=32),
 certificate bytea not null check(octet_length(certificate)=64),
 last_seen timestamptz not null default now(), revoked_at timestamptz,
 unique(user_id,id)
);
create index devices_user on hulog.devices(user_id,revoked_at);
create table hulog.spaces (
 id uuid primary key, kind text not null check(kind in ('personal','shared')),
 owner_id uuid not null references hulog.accounts(id), owner_member uuid not null,
 head bigint not null default 0 check(head>=0), epoch int not null default 1 check(epoch>0),
 policy_version int not null default 1 check(policy_version>0),
 trashed_at timestamptz, purge_at timestamptz
);
create unique index one_personal on hulog.spaces(owner_id) where kind='personal';
create table hulog.memberships (
 id uuid primary key, space uuid not null references hulog.spaces(id), user_id uuid not null references hulog.accounts(id),
 role text not null check(role in ('owner','admin','member','viewer')),
 color_slot int not null check(color_slot between 0 and 19),
 joined_seq bigint not null default 0 check(joined_seq>=0), left_seq bigint check(left_seq>=joined_seq),
 unique(space,id), unique(space,id,user_id)
);
alter table hulog.spaces add foreign key(id,owner_member,owner_id)
 references hulog.memberships(space,id,user_id) deferrable initially deferred;
create unique index active_user on hulog.memberships(user_id,space) where left_seq is null;
create unique index active_color on hulog.memberships(space,color_slot) where left_seq is null;
create unique index active_owner on hulog.memberships(space) where left_seq is null and role='owner';
create table hulog.grants (
 space uuid not null, epoch int not null check(epoch>0), member uuid not null,
 key_version int not null check(key_version>0), sealed_key bytea not null,
 sender_device uuid not null references hulog.devices(id), signature bytea not null check(octet_length(signature)=64),
 primary key(space,epoch,member,key_version), foreign key(space,member) references hulog.memberships(space,id)
);
