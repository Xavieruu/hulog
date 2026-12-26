-- Private notifications carry a cursor only. PostgreSQL publishes at commit.
create function hulog.notify_cursor() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
   perform realtime.send(jsonb_build_object('head',new.head::text),'cursor','hulog:'||new.id::text,true);
 end if;
 return new;
end $$;
revoke execute on function hulog.notify_cursor() from public;
create trigger publish_cursor after update of head on hulog.spaces
 for each row when(new.head>old.head) execute function hulog.notify_cursor();

create function hulog.can_receive(topic text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from hulog.memberships m join hulog.devices d on d.user_id=m.user_id
  where m.user_id=(select auth.uid()) and m.left_seq is null and d.revoked_at is null
  and d.session_id::text=(select auth.jwt()->>'session_id') and topic='hulog:'||m.space::text)
$$;
revoke execute on function hulog.can_receive(text) from public;
grant execute on function hulog.can_receive(text) to authenticated;
do $$begin
 if to_regclass('realtime.messages') is not null then
 execute 'create policy hulog_cursor on realtime.messages for select to authenticated using (extension=''broadcast'' and hulog.can_receive((select realtime.topic())))';
 end if;
end $$;
