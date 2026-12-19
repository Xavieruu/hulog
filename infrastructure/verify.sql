-- Run with psql -v ON_ERROR_STOP=1 against the isolated local stack.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
insert into hulog.accounts(id,root_public,recovery_box) values ('11111111-1111-4111-8111-111111111111',decode(repeat('01',32),'hex'),decode('ff','hex'));
set local role anon;
do $$begin
 perform id from hulog.accounts;
 raise exception 'anonymous read permitted';
 exception when insufficient_privilege then null;
end$$;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$begin if exists(select id from hulog.accounts) then raise exception 'unrelated read permitted'; end if; end$$;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$begin if (select count(id) from hulog.accounts)<>1 then raise exception 'self read failed'; end if;end$$;
do $$begin
 delete from hulog.accounts;
 raise exception 'direct write permitted';
 exception when insufficient_privilege then null;
end$$;
rollback;
