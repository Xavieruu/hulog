grant update(left_seq) on hulog.memberships to hulog_api;
alter table hulog.events add column actor_role text check(actor_role in ('owner','admin','member'));
