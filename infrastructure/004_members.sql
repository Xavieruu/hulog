create table hulog.invites (
 id uuid primary key,
 space uuid not null references hulog.spaces(id),
 code_hash bytea not null unique,
 created_by uuid not null references hulog.memberships(id),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 used_at timestamptz
);
create index invites_space on hulog.invites(space, expires_at);

create table hulog.join_requests (
 id uuid primary key,
 space uuid not null references hulog.spaces(id),
 invite uuid not null references hulog.invites(id),
 user_id uuid not null references hulog.accounts(id),
 status text not null default 'pending' check(status in ('pending','accepted','denied','expired')),
 requested_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references hulog.memberships(id),
 unique(invite,user_id)
);
create index join_requests_space on hulog.join_requests(space,status,requested_at);
grant select,insert,update on hulog.invites,hulog.join_requests to hulog_api;
grant all privileges on hulog.memberships,hulog.spaces to hulog_api;
