-- The local Supabase migration login is not a superuser. Require explicit SET ROLE.
grant hulog_api to postgres with inherit false;
