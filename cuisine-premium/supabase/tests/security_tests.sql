-- Tests de sécurité Cuisine Premium : chaque compte n'accède qu'à ses propres projets.
\set ON_ERROR_STOP 1
\pset tuples_only on
set client_min_messages = notice;

create schema tests;
grant usage on schema tests to anon, authenticated;
create table tests.users (name text primary key, id uuid not null);
grant select on tests.users to anon, authenticated;
create function tests.as_user(p_name text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from tests.users where name = p_name), 'role', 'authenticated')::text, false);
$$;
create function tests.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'ÉCHEC : %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
create function tests.throws(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then raise notice 'ok - % (%)', p_msg, sqlerrm; return; end;
  raise exception 'ÉCHEC : % — aucune erreur levée', p_msg;
end $$;

insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'a@test'), ('22222222-2222-2222-2222-222222222222', 'b@test');
insert into tests.users values ('alice', '11111111-1111-1111-1111-111111111111'), ('bob', '22222222-2222-2222-2222-222222222222');
select tests.ok((select count(*) from public.profiles) = 2, 'profil créé automatiquement à l''inscription (rôle client)');

-- Alice crée son projet
set role authenticated;
select tests.as_user('alice');
insert into public.projects (id, name, budget_total) values ('a0000000-0000-0000-0000-000000000001', 'Cuisine Alice', 1000000);
insert into public.project_steps (project_id, position, title, status) values ('a0000000-0000-0000-0000-000000000001', 0, 'Mesures', 'doing');
insert into public.expenses (project_id, label, category, amount, spent_on, status) values ('a0000000-0000-0000-0000-000000000001', 'Acompte', 'meubles', 300000, '2026-12-01', 'paid');
insert into public.tasks (project_id, title, due) values ('a0000000-0000-0000-0000-000000000001', 'RDV électricien', '2026-12-03');
insert into public.budget_envelopes values ('a0000000-0000-0000-0000-000000000001', 'meubles', 500000);
select tests.ok((select owner_id from public.projects) = '11111111-1111-1111-1111-111111111111', 'owner_id rempli avec auth.uid()');
select tests.throws($$insert into public.projects (name, owner_id) values ('pirate', '22222222-2222-2222-2222-222222222222')$$, 'impossible de créer un projet au nom d''un autre');
select tests.throws($$insert into public.expenses (project_id, label, category, amount, spent_on, status) values ('a0000000-0000-0000-0000-000000000001', 'x', 'meubles', -5, '2026-12-01', 'paid')$$, 'montant négatif refusé');
select tests.throws($$update public.profiles set role = 'admin'$$, 'un client ne peut pas se donner le rôle admin');
update public.profiles set display_name = 'Alice';
select tests.ok((select display_name from public.profiles) = 'Alice', 'le nom affiché reste modifiable');
select tests.throws($$select count(*) from public.audit_log$$, 'journal d''audit illisible depuis l''API');

-- Bob ne voit et ne modifie rien d'Alice
select tests.as_user('bob');
select tests.ok((select count(*) from public.projects) = 0, 'Bob ne voit pas le projet d''Alice');
select tests.ok((select count(*) from public.expenses) = 0, 'Bob ne voit pas les dépenses d''Alice');
select tests.ok((select count(*) from public.tasks) = 0, 'Bob ne voit pas les tâches d''Alice');
select tests.ok((select count(*) from public.profiles) = 1, 'Bob ne voit que son propre profil');
select tests.throws($$insert into public.tasks (project_id, title) values ('a0000000-0000-0000-0000-000000000001', 'intrusion')$$, 'Bob ne peut pas ajouter de tâche au projet d''Alice');
update public.projects set name = 'piraté';
delete from public.expenses;
delete from public.projects;

-- Anonyme : aucun accès
reset role;
set role anon;
select tests.throws($$select count(*) from public.projects$$, 'anon n''a aucun droit sur les projets');
select tests.throws($$select public.delete_my_account()$$, 'anon ne peut pas supprimer de compte');

reset role;
select tests.ok((select name from public.projects) = 'Cuisine Alice', 'les modifications de Bob n''ont rien changé');
select tests.ok((select count(*) from public.expenses) = 1, 'la suppression de Bob n''a rien supprimé');

-- Suppression de compte : toutes les données d'Alice disparaissent, celles de Bob restent
set role authenticated;
select tests.as_user('bob');
insert into public.projects (name) values ('Cuisine Bob');
select tests.as_user('alice');
select public.delete_my_account();
reset role;
select tests.ok((select count(*) from public.projects) = 1, 'suppression du compte : projets d''Alice effacés, celui de Bob conservé');
select tests.ok((select count(*) from public.expenses) = 0 and (select count(*) from public.tasks) = 0, 'suppression en cascade des dépenses et tâches');
select tests.ok((select count(*) from public.audit_log where action = 'account_deleted') = 1, 'suppression tracée sans donnée personnelle');
