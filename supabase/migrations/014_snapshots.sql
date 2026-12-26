-- Streams are append-only. Each manifest references the contiguous prefix 1..head.
create table hulog.chunks(
 space uuid references hulog.spaces on delete cascade, seq bigint check(seq>0),
 wire text not null, primary key(space,seq)
);
create table hulog.snapshots(
 space uuid references hulog.spaces on delete cascade, day date, head bigint not null,
 digest text not null, checkpoint text, primary key(space,day)
);
create view hulog.chunk_refs with (security_invoker=true) as
 select c.space,c.seq,count(s.day) refs from hulog.chunks c left join hulog.snapshots s
 on s.space=c.space and s.head>=c.seq group by c.space,c.seq;
alter table hulog.snapshots enable row level security;
alter table hulog.chunks enable row level security;
create policy server_access on hulog.snapshots to hulog_api using(true) with check(true);
create policy server_access on hulog.chunks to hulog_api using(true) with check(true);
grant select,insert,delete on hulog.chunks,hulog.snapshots to hulog_api;
grant select on hulog.chunk_refs to hulog_api;
