-- Cuisine Premium — schéma initial (phase 1b, NON DÉPLOYÉ).
-- Principe : chaque donnée appartient à un compte ; RLS « propriétaire uniquement » partout.
-- Montants en centimes (bigint), dates en date ISO.

-- ───────────── Profils et rôles ─────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  role text not null default 'client' check (role in ('client', 'artisan', 'partner', 'admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.profiles from anon;
-- Le rôle n'est jamais modifiable par l'utilisateur : seule la colonne display_name l'est
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated;

-- Profil créé automatiquement à l'inscription
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ───────────── Projets ─────────────
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  budget_total bigint not null default 0 check (budget_total between 0 and 10000000000),
  room_length_cm numeric(7, 1) check (room_length_cm > 0 and room_length_cm <= 10000),
  room_width_cm numeric(7, 1) check (room_width_cm > 0 and room_width_cm <= 10000),
  room_height_cm numeric(6, 1) check (room_height_cm > 0 and room_height_cm <= 1000),
  notes text not null default '' check (char_length(notes) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_owner_idx on public.projects (owner_id);
alter table public.projects enable row level security;
create policy "projects_all_own" on public.projects for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.projects from anon;

-- Vrai si le projet appartient à l'utilisateur connecté (utilisé par les tables enfants)
create function public.owns_project(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects where id = p_project and owner_id = (select auth.uid()));
$$;
revoke all on function public.owns_project(uuid) from public, anon;
grant execute on function public.owns_project(uuid) to authenticated;

create table public.project_steps (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  position smallint not null check (position between 0 and 39),
  title text not null check (char_length(title) between 1 and 80),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done', 'skipped'))
);
create index project_steps_project_idx on public.project_steps (project_id, position);

create table public.budget_envelopes (
  project_id uuid not null references public.projects (id) on delete cascade,
  category text not null check (category in ('meubles', 'facades', 'plan', 'electromenager', 'evier', 'eclairage', 'travaux', 'pose', 'livraison', 'divers')),
  planned bigint not null check (planned > 0 and planned <= 10000000000),
  primary key (project_id, category)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 120),
  category text not null check (category in ('meubles', 'facades', 'plan', 'electromenager', 'evier', 'eclairage', 'travaux', 'pose', 'livraison', 'divers')),
  amount bigint not null check (amount > 0 and amount <= 10000000000),
  spent_on date not null,
  supplier text not null default '' check (char_length(supplier) <= 120),
  status text not null check (status in ('paid', 'upcoming')),
  created_at timestamptz not null default now()
);
create index expenses_project_idx on public.expenses (project_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  due date,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index tasks_project_idx on public.tasks (project_id);

-- RLS identique pour toutes les tables enfants
do $$
declare t text;
begin
  foreach t in array array['project_steps', 'budget_envelopes', 'expenses', 'tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id))',
      t || '_own', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Date de modification du projet tenue par la base
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger projects_touch before update on public.projects for each row execute function public.touch_updated_at();

-- ───────────── Journal d'audit (actions sensibles) ─────────────
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  target text,
  created_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
-- Aucune politique : illisible et non modifiable depuis l'API ; écrit uniquement par des fonctions serveur
revoke all on public.audit_log from anon, authenticated;

-- ───────────── RGPD : suppression du compte ─────────────
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Non authentifié';
  end if;
  insert into public.audit_log (actor_id, action) values (null, 'account_deleted');
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
