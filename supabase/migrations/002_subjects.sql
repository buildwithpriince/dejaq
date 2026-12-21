-- 002_subjects: subjects students add, and the papers in them (docs/PLAN-ACCOUNTS.md, part 2).
-- Run it once in Supabase, after 001: SQL Editor > paste > Run. tests/own.test.ts runs this same file.
--
-- Who sees what is decided here, in the functions, and not in our server:
--   a paper that isn't shared: only the student who added it;
--   a shared one: members of its subject whose profile still has the same exam body, course and branch;
--   who added a paper: nobody. The functions only ever say "mine" or not.
-- The page pictures are rows too, so a paper and its pictures always disappear together.

create table public.subjects (
  id text primary key check (id ~ '^my[a-z2-7]{10}$'),          -- random, OWN_CODE in shared/own.ts
  name text not null check (char_length(name) between 2 and 80),
  name_key text not null check (name_key <> ''),                -- keyOf(name)
  topics jsonb not null check (jsonb_typeof(topics) = 'array'),
  -- Who sits this paper: copied from the profile of the student who added the subject.
  exam_body_id uuid not null references public.colleges (id),
  course_key text not null,
  branch_key text not null,
  semester smallint not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index subjects_match on public.subjects (exam_body_id, course_key, branch_key, semester);
create index subjects_creator on public.subjects (created_by);

create table public.subject_members (
  subject_id text not null references public.subjects (id) on delete cascade,
  account uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (subject_id, account)
);
create index subject_members_account on public.subject_members (account, joined_at);

create table public.papers (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),            -- the upload's id
  subject_id text not null references public.subjects (id) on delete cascade,
  owner uuid references public.profiles (id) on delete set null, -- null: the student left, a shared paper stays
  year smallint not null check (year between 2000 and 2100),
  session text not null check (session in ('endsem', 'midsem', 'remedial')),
  content jsonb not null,                                       -- UploadedPaper in shared/upload.ts
  file_hash text not null,
  shared boolean not null,
  taken_down boolean not null default false,                    -- an admin decided: never shared again
  created_at timestamptz not null default now()
);
create index papers_subject on public.papers (subject_id, created_at);
create index papers_owner on public.papers (owner);

create table public.paper_pages (
  paper_id text not null references public.papers (id) on delete cascade,
  page smallint not null check (page between 1 and 12),
  image bytea not null check (octet_length(image) <= 1572864),
  primary key (paper_id, page)
);
-- Pictures are packed already. Trying to pack them again only costs time.
alter table public.paper_pages alter column image set storage external;

create table public.paper_confirmations (
  paper_id text not null references public.papers (id) on delete cascade,
  account uuid not null references public.profiles (id) on delete cascade,
  primary key (paper_id, account)
);
create index paper_confirmations_account on public.paper_confirmations (account);

create table public.paper_reports (
  paper_id text not null references public.papers (id) on delete cascade,
  account uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('wrong', 'names', 'not-allowed', 'rude')),
  settled boolean not null default false,                       -- an admin looked and kept the paper
  created_at timestamptz not null default now(),
  primary key (paper_id, account)
);
create index paper_reports_account on public.paper_reports (account);

alter table public.subjects enable row level security;
alter table public.subject_members enable row level security;
alter table public.papers enable row level security;
alter table public.paper_pages enable row level security;
alter table public.paper_confirmations enable row level security;
alter table public.paper_reports enable row level security;
revoke all on public.subjects, public.subject_members, public.papers, public.paper_pages,
  public.paper_confirmations, public.paper_reports from public, anon, authenticated;
grant select, insert, update, delete on public.subjects, public.subject_members, public.papers, public.paper_pages,
  public.paper_confirmations, public.paper_reports to service_role;

-- ---------------------------------------------------------------- who may do what

create function public.is_member(p_account uuid, p_subject text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.subject_members m where m.subject_id = p_subject and m.account = p_account)
$$;

-- The same exam. p_semester_too = false for a student who already joined: moving on to the next
-- semester doesn't take last semester's papers away.
create function public.same_exam(p_account uuid, p_subject text, p_semester_too boolean) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.subjects s
      on s.exam_body_id = p.exam_body_id and s.course_key = p.course_key and s.branch_key = p.branch_key
      and (s.semester = p.semester or not p_semester_too)
    where p.id = p_account and s.id = p_subject)
$$;

-- Hidden until an admin looks: one report about a name on the paper, or two about anything.
create function public.paper_hidden(p_paper text) returns boolean
language sql stable set search_path = '' as $$
  select count(*) >= 2 or count(*) filter (where r.reason = 'names') >= 1
  from public.paper_reports r where r.paper_id = p_paper and not r.settled
$$;

create function public.paper_visible(p_account uuid, p_paper text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.papers p
    where p.id = p_paper and public.is_member(p_account, p.subject_id)
      and (p.owner = p_account or (p.shared and not public.paper_hidden(p.id) and public.same_exam(p_account, p.subject_id, false))))
$$;

-- ---------------------------------------------------------------- subjects

create function public.subject_row(p_account uuid, p_id text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'code', s.id, 'name', s.name, 'topics', jsonb_array_length(s.topics),
    'papers', (select count(distinct (p.year, p.session)) from public.papers p
                where p.subject_id = s.id and case when public.is_member(p_account, s.id) then public.paper_visible(p_account, p.id)
                                                  else p.shared and not public.paper_hidden(p.id) end),
    'students', (select count(*) from public.subject_members m where m.subject_id = s.id))
  from public.subjects s where s.id = p_id
$$;

-- Your subjects, and the ones your classmates added. Null without a profile.
create function public.subject_list(p_account uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'mine', (select coalesce(jsonb_agg(public.subject_row(p_account, m.subject_id) order by m.joined_at, m.subject_id), '[]'::jsonb)
              from public.subject_members m where m.account = p_account),
    'course', (select coalesce(jsonb_agg(public.subject_row(p_account, c.id) order by c.name_key, c.created_at, c.id), '[]'::jsonb)
                from (select s.* from public.subjects s
                       where s.exam_body_id = p.exam_body_id and s.course_key = p.course_key and s.branch_key = p.branch_key
                         and s.semester = p.semester and not public.is_member(p_account, s.id)
                       order by (select count(*) from public.subject_members m where m.subject_id = s.id) desc, s.created_at limit 50) c))
  from public.profiles p where p.id = p_account
$$;

-- 'ok', or why not: 'no-profile', 'full' (too many subjects).
create function public.subject_add(p_account uuid, p_id text, p_name text, p_name_key text, p_topics jsonb, p_max integer) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles p where p.id = p_account for update; -- one at a time per student
  if not found then return to_jsonb('no-profile'::text); end if;
  if (select count(*) from public.subject_members m where m.account = p_account) >= p_max then return to_jsonb('full'::text); end if;
  insert into public.subjects (id, name, name_key, topics, exam_body_id, course_key, branch_key, semester, created_by)
    select p_id, p_name, p_name_key, p_topics, p.exam_body_id, p.course_key, p.branch_key, p.semester, p.id
    from public.profiles p where p.id = p_account;
  insert into public.subject_members (subject_id, account) values (p_id, p_account);
  return to_jsonb('ok'::text);
end
$$;

-- 'ok', 'full', or 'gone' when it isn't a subject of this student's course.
create function public.subject_join(p_account uuid, p_subject text, p_max integer) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles p where p.id = p_account for update;
  if public.is_member(p_account, p_subject) then return to_jsonb('ok'::text); end if;
  perform 1 from public.subjects s where s.id = p_subject for share; -- it can't be removed meanwhile
  if not found or not public.same_exam(p_account, p_subject, true) then return to_jsonb('gone'::text); end if;
  if (select count(*) from public.subject_members m where m.account = p_account) >= p_max then return to_jsonb('full'::text); end if;
  insert into public.subject_members (subject_id, account) values (p_subject, p_account);
  return to_jsonb('ok'::text);
end
$$;

-- The one who added it, or whoever is the only one there.
create function public.may_edit(p_account uuid, p_subject text) returns boolean
language sql stable set search_path = '' as $$
  select public.is_member(p_account, p_subject) and (
    exists (select 1 from public.subjects s where s.id = p_subject and s.created_by = p_account)
    or (select count(*) from public.subject_members m where m.subject_id = p_subject) = 1)
$$;

create function public.subject_topics(p_account uuid, p_subject text, p_topics jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if not public.may_edit(p_account, p_subject) then return to_jsonb(false); end if;
  update public.subjects set topics = p_topics where id = p_subject;
  return to_jsonb(true);
end
$$;

-- Private papers go with the student. Shared ones stay for the others, with no link to anybody.
-- An empty subject nobody is in goes too.
create function public.drop_member(p_account uuid, p_subject text) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.subjects s where s.id = p_subject for update;
  delete from public.papers where owner = p_account and subject_id = p_subject and not shared;
  update public.papers set owner = null where owner = p_account and subject_id = p_subject;
  delete from public.subject_members where subject_id = p_subject and account = p_account;
  delete from public.subjects s where s.id = p_subject
    and not exists (select 1 from public.subject_members m where m.subject_id = s.id)
    and not exists (select 1 from public.papers p where p.subject_id = s.id);
end
$$;

create function public.subject_leave(p_account uuid, p_subject text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if not public.is_member(p_account, p_subject) then return to_jsonb(false); end if;
  perform public.drop_member(p_account, p_subject);
  return to_jsonb(true);
end
$$;

-- Deleting an account deletes its profile, and that takes the private papers along.
create function public.profile_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s text;
begin
  for s in select m.subject_id from public.subject_members m where m.account = old.id loop
    perform public.drop_member(old.id, s);
  end loop;
  return old;
end
$$;
create trigger profile_gone before delete on public.profiles for each row execute function public.profile_gone();

-- ---------------------------------------------------------------- papers

-- The subject with every paper this student may see. Null when they aren't in it.
create function public.subject_open(p_account uuid, p_subject text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'code', s.id, 'name', s.name, 'topics', s.topics, 'canEdit', public.may_edit(p_account, s.id),
    'students', (select count(*) from public.subject_members m where m.subject_id = s.id),
    'papers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'content', p.content, 'mine', p.owner is not distinct from p_account, 'shared', p.shared,
        'takenDown', p.taken_down, 'hidden', public.paper_hidden(p.id),
        'confirmed', (select count(*) from public.paper_confirmations c where c.paper_id = p.id),
        'confirmedByMe', exists (select 1 from public.paper_confirmations c where c.paper_id = p.id and c.account = p_account),
        'reportedByMe', exists (select 1 from public.paper_reports r where r.paper_id = p.id and r.account = p_account),
        'pages', (select count(*) from public.paper_pages g where g.paper_id = p.id)
      ) order by p.created_at, p.id), '[]'::jsonb)
      from (select * from public.papers x where x.subject_id = s.id and public.paper_visible(p_account, x.id)
             order by (x.owner = p_account) desc nulls last, x.created_at limit 60) p))
  from public.subjects s where s.id = p_subject and public.is_member(p_account, p_subject)
$$;

-- p_pages: the pictures as base64, only for a paper that is shared. False when the student left
-- the subject meanwhile, sent this very paper before, or the space for pictures is used up.
create function public.paper_add(
  p_account uuid, p_subject text, p_id text, p_year integer, p_session text, p_content jsonb,
  p_hash text, p_shared boolean, p_pages jsonb, p_max_papers integer, p_max_bytes bigint
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.subject_members m where m.subject_id = p_subject and m.account = p_account for update;
  if not found then return to_jsonb(false); end if;
  if (select count(*) from public.papers p where p.subject_id = p_subject and p.owner = p_account) >= p_max_papers
    or exists (select 1 from public.papers p where p.subject_id = p_subject and p.owner = p_account and p.year = p_year and p.session = p_session)
  then return to_jsonb(false); end if;
  if p_shared and public.page_bytes() > p_max_bytes then return to_jsonb(false); end if;
  insert into public.papers (id, subject_id, owner, year, session, content, file_hash, shared)
    values (p_id, p_subject, p_account, p_year, p_session, p_content, p_hash, p_shared);
  if p_shared then
    insert into public.paper_pages (paper_id, page, image)
      select p_id, e.nr, pg_catalog.decode(e.image, 'base64') from jsonb_array_elements_text(p_pages) with ordinality as e (image, nr);
  end if;
  return to_jsonb(true);
end
$$;

-- How much the pictures take. They aren't packed, so Postgres knows each size without reading them.
create function public.page_bytes() returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(octet_length(g.image)), 0)::bigint from public.paper_pages g
$$;

-- "not sure: X or Y?" The student's own choice, in one step, so two quick taps can't undo each other.
create function public.paper_pick(p_account uuid, p_id text, p_question text, p_topic text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  update public.papers p set content = jsonb_set(p.content, array['matches', p_question, 'picked'], to_jsonb(p_topic))
    where p.id = p_id and p.owner = p_account and p.content -> 'matches' ? p_question
      and exists (select 1 from public.subjects s, jsonb_array_elements(s.topics) t where s.id = p.subject_id and t ->> 'topic' = p_topic);
  return to_jsonb(found);
end
$$;

-- Makes a shared paper private again. Its pictures go, so it can't be shared again later.
create function public.paper_unshare(p_account uuid, p_id text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  update public.papers set shared = false where id = p_id and owner = p_account and shared;
  if not found then return to_jsonb(false); end if;
  delete from public.paper_pages where paper_id = p_id;
  delete from public.paper_confirmations where paper_id = p_id;
  delete from public.paper_reports where paper_id = p_id;
  return to_jsonb(true);
end
$$;

create function public.paper_delete(p_account uuid, p_id text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  delete from public.papers where id = p_id and owner = p_account;
  return to_jsonb(found);
end
$$;

-- A second student says it is the real paper. Never the one who added it.
create function public.paper_confirm(p_account uuid, p_id text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.papers p where p.id = p_id and p.shared and p.owner is distinct from p_account)
    or not public.paper_visible(p_account, p_id) then return to_jsonb(false); end if;
  insert into public.paper_confirmations (paper_id, account) values (p_id, p_account) on conflict do nothing;
  return to_jsonb(true);
end
$$;

create function public.paper_report(p_account uuid, p_id text, p_reason text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.papers p where p.id = p_id and p.shared and p.owner is distinct from p_account)
    or not public.paper_visible(p_account, p_id) then return to_jsonb(false); end if;
  insert into public.paper_reports (paper_id, account, reason) values (p_id, p_account, p_reason) on conflict do nothing;
  delete from public.paper_confirmations where paper_id = p_id and account = p_account;
  return to_jsonb(true);
end
$$;

-- One page as base64, or null when this student may not see it.
create function public.paper_page(p_account uuid, p_id text, p_page integer) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb((
    select pg_catalog.encode(g.image, 'base64') from public.paper_pages g
    where g.paper_id = p_id and g.page = p_page and public.paper_visible(p_account, p_id)))
$$;

-- ---------------------------------------------------------------- admin

create function public.paper_queue() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('bytes', public.page_bytes(), 'papers', coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'subject', q.name, 'year', q.year, 'session', q.session, 'hidden', public.paper_hidden(q.id),
      'pages', (select count(*) from public.paper_pages g where g.paper_id = q.id),
      'reasons', (select jsonb_agg(r.reason order by r.created_at) from public.paper_reports r where r.paper_id = q.id and not r.settled)
    ) order by q.first, q.id), '[]'::jsonb))
  from (
    select p.id, s.name, p.year, p.session, min(r.created_at) as first
    from public.paper_reports r join public.papers p on p.id = r.paper_id join public.subjects s on s.id = p.subject_id
    where not r.settled and p.shared group by p.id, s.name, p.year, p.session order by min(r.created_at) limit 100
  ) q
$$;

create function public.paper_admin_page(p_id text, p_page integer) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb((
    select pg_catalog.encode(g.image, 'base64') from public.paper_pages g
    where g.paper_id = p_id and g.page = p_page
      and exists (select 1 from public.paper_reports r where r.paper_id = p_id and not r.settled)))
$$;

-- Keep it, or take it down: the pictures go at once and only the student who added it keeps the questions.
create function public.paper_decide(p_id text, p_keep boolean) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.paper_reports r where r.paper_id = p_id and not r.settled) then return to_jsonb(false); end if;
  if p_keep then
    update public.paper_reports set settled = true where paper_id = p_id;
    return to_jsonb(true);
  end if;
  delete from public.papers where id = p_id and owner is null;
  update public.papers set shared = false, taken_down = true where id = p_id;
  delete from public.paper_pages where paper_id = p_id;
  delete from public.paper_confirmations where paper_id = p_id;
  delete from public.paper_reports where paper_id = p_id;
  return to_jsonb(true);
end
$$;

-- As in 001, and now the subjects of a college that turned out to be another one move along.
create or replace function public.college_decide(p_id uuid, p_same_as uuid) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.colleges c where c.id = p_id and c.status = 'review' for update;
  if not found then return to_jsonb(false); end if;
  if p_same_as is null then
    update public.colleges set status = 'listed' where id = p_id;
    return to_jsonb(true);
  end if;
  if not exists (select 1 from public.colleges c where c.id = p_same_as and c.status = 'listed') then return to_jsonb(false); end if;
  update public.profiles set college_id = p_same_as where college_id = p_id;
  update public.profiles set exam_body_id = p_same_as where exam_body_id = p_id;
  update public.subjects set exam_body_id = p_same_as where exam_body_id = p_id;
  update public.colleges set university_id = p_same_as where university_id = p_id;
  delete from public.colleges where id = p_id;
  return to_jsonb(true);
end
$$;

-- Postgres lets everyone run a new function. Not here.
do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'is_member', 'same_exam', 'paper_hidden', 'paper_visible', 'subject_row', 'subject_list', 'subject_add', 'subject_join', 'may_edit',
    'subject_topics', 'drop_member', 'subject_leave', 'profile_gone', 'subject_open', 'paper_add', 'page_bytes', 'paper_pick',
    'paper_unshare', 'paper_delete', 'paper_confirm', 'paper_report', 'paper_page', 'paper_queue', 'paper_admin_page', 'paper_decide')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;
