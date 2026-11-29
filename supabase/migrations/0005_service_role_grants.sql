-- StrongM8 app — let the server's service role read and write the tables.
-- Run after 0004. Safe to re-run.
--
-- The server uses the secret key (service_role) only to send notifications:
-- it reads push subscriptions, settings and who to notify, and writes the
-- notification log. Earlier migrations granted table access to signed-in
-- users only, and this project doesn't grant service_role automatically.
-- service_role already bypasses row-level security; it just needs the grants.

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tables, sequences and functions added later get the same access.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
