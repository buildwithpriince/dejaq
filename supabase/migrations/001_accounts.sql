-- 001_accounts: colleges and student profiles (docs/PLAN-ACCOUNTS.md).
-- Run it once in Supabase: SQL Editor > paste > Run. tests/accounts.test.ts runs this same file.
--
-- Only our server comes in here, with the secret key (role service_role). Row level security
-- is on without any policy, and nothing is granted to the public roles, so the publishable
-- key can read nothing. The server calls the functions below and never touches a table itself.

create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('university', 'college')),
  name text not null check (char_length(name) between 3 and 200),
  name_key text not null,                  -- keyOf(name) in shared/account.ts
  city text not null default '',
  city_key text not null default '',
  state text not null default '',
  university_id uuid references public.colleges (id),  -- null: not known, or it belongs to none
  aishe_code text unique,                  -- from the AISHE directory; null when a student added it
  status text not null default 'listed' check (status in ('listed', 'review')),
  suggested_by uuid references auth.users (id) on delete set null,
  search text not null,                    -- lower case words: name, initials, city, state
  created_at timestamptz not null default now()
);
create index colleges_name on public.colleges (name_key);
create index colleges_university on public.colleges (university_id);
create index colleges_suggested on public.colleges (suggested_by);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  college_id uuid not null references public.colleges (id),
  exam_body_id uuid not null references public.colleges (id),  -- who sets the paper
  course text not null,
  course_key text not null check (course_key <> ''),           -- studyKey(course)
  branch text not null default '',
  branch_key text not null default '',
  semester smallint not null check (semester between 1 and 12),
  semester_set_at timestamptz not null default now(),
  phone text check (phone ~ '^\+?[0-9]{10,15}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Who sits the same paper (part 2 adds the subject).
create index profiles_match on public.profiles (exam_body_id, course_key, branch_key, semester);
create index profiles_college on public.profiles (college_id);

alter table public.colleges enable row level security;
alter table public.profiles enable row level security;
revoke all on public.colleges, public.profiles from public, anon, authenticated;
grant select, insert, update, delete on public.colleges, public.profiles to service_role;

-- ---------------------------------------------------------------- colleges

create function public.college_json(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'name', c.name, 'city', c.city, 'state', c.state,
    'university', case when u.id is null then null else jsonb_build_object('id', u.id, 'name', u.name) end)
  from public.colleges c left join public.colleges u on u.id = c.university_id
  where c.id = p_id
$$;

-- Every word must start a word of the college. p_words are letters and digits only (keyOf).
-- About 45,000 short rows: reading them all takes a few hundredths of a second.
create function public.college_search(p_words text[], p_account uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.college_json(hit.id) order by hit.place), '[]'::jsonb)
  from (
    select c.id, row_number() over (
             order by (c.kind = 'university') desc, (c.name_key like array_to_string(p_words, ' ') || '%') desc,
                      char_length(c.name), c.name, c.id) as place
    from public.colleges c
    where (c.status = 'listed' or c.suggested_by = p_account)
      and cardinality(p_words) > 0
      and (select bool_and(' ' || c.search like '% ' || w || '%') from unnest(p_words) w)
    order by place
    limit 8
  ) hit
$$;

-- "not listed? add yours". The same name in the same city is the same college, so a second
-- student joins the first one's. Null when this account added too many, or the university is unknown.
create function public.college_add(
  p_account uuid, p_name text, p_name_key text, p_city text, p_city_key text, p_search text, p_university uuid, p_max integer
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  found_id uuid;
begin
  -- One at a time, so two students can't add the same college side by side.
  perform pg_catalog.pg_advisory_xact_lock(710001);
  select c.id into found_id from public.colleges c
    where c.name_key = p_name_key and c.city_key = p_city_key
    order by (c.status = 'listed') desc, c.created_at limit 1;
  if found_id is null then
    if (select count(*) from public.colleges c where c.suggested_by = p_account) >= p_max then return null; end if;
    if p_university is not null and not exists (
      select 1 from public.colleges c where c.id = p_university and c.kind = 'university' and c.status = 'listed'
    ) then return null; end if;
    insert into public.colleges (kind, name, name_key, city, city_key, university_id, status, suggested_by, search)
      values ('college', p_name, p_name_key, p_city, p_city_key, p_university, 'review', p_account, p_search)
      returning id into found_id;
  end if;
  return public.college_json(found_id);
end
$$;

create function public.college_queue() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.college_json(q.id) || jsonb_build_object('students', q.students) order by q.created_at, q.id), '[]'::jsonb)
  from (
    select c.id, c.created_at,
           (select count(*) from public.profiles p where p.college_id = c.id or p.exam_body_id = c.id) as students
    from public.colleges c where c.status = 'review' order by c.created_at, c.id limit 100
  ) q
$$;

-- Admin: put a student's college on the list, or (p_same_as) move its students to one that is
-- already there. False when it isn't waiting, or p_same_as isn't a listed college.
create function public.college_decide(p_id uuid, p_same_as uuid) returns jsonb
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
  update public.colleges set university_id = p_same_as where university_id = p_id;
  delete from public.colleges where id = p_id;
  return to_jsonb(true);
end
$$;

-- The government list, in batches (npm run colleges:load). Running it again updates the rows.
create function public.college_import(p_rows jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  insert into public.colleges (kind, name, name_key, city, city_key, state, aishe_code, university_id, search)
    select r.kind, r.name, r.name_key, r.city, r.city_key, r.state, r.code, u.id, r.search
    from jsonb_to_recordset(p_rows) as r (
      kind text, name text, name_key text, city text, city_key text, state text, code text, university_code text, search text)
    left join public.colleges u on u.aishe_code = r.university_code
  on conflict (aishe_code) do update set
    kind = excluded.kind, name = excluded.name, name_key = excluded.name_key, city = excluded.city, city_key = excluded.city_key,
    state = excluded.state, university_id = excluded.university_id, search = excluded.search;
  get diagnostics n = row_count;
  return to_jsonb(n);
end
$$;

-- ---------------------------------------------------------------- profiles

create function public.profile_get(p_account uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'college', public.college_json(p.college_id),
    'examBody', jsonb_build_object('id', b.id, 'name', b.name),
    'course', p.course, 'branch', p.branch, 'semester', p.semester, 'phone', p.phone,
    'semesterSetAt', floor(extract(epoch from p.semester_set_at) * 1000)::bigint)
  from public.profiles p join public.colleges b on b.id = p.exam_body_id
  where p.id = p_account
$$;

-- False when the college isn't one this account may pick, or the exam body is neither a listed
-- university nor the college itself.
create function public.profile_save(
  p_account uuid, p_college uuid, p_exam_body uuid, p_course text, p_course_key text,
  p_branch text, p_branch_key text, p_semester integer, p_phone text
) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.colleges c where c.id = p_college) then return to_jsonb(false); end if;
  if p_exam_body <> p_college and not exists (
    select 1 from public.colleges c where c.id = p_exam_body and c.kind = 'university' and c.status = 'listed'
  ) then return to_jsonb(false); end if;
  insert into public.profiles (id, college_id, exam_body_id, course, course_key, branch, branch_key, semester, phone)
    values (p_account, p_college, p_exam_body, p_course, p_course_key, p_branch, p_branch_key, p_semester, p_phone)
  on conflict (id) do update set
    college_id = excluded.college_id, exam_body_id = excluded.exam_body_id, course = excluded.course, course_key = excluded.course_key,
    branch = excluded.branch, branch_key = excluded.branch_key, semester = excluded.semester, phone = excluded.phone,
    semester_set_at = now(), updated_at = now();
  return to_jsonb(true);
end
$$;

-- Postgres lets everyone run a new function. Not here.
revoke execute on function
  public.college_json(uuid), public.college_search(text[], uuid),
  public.college_add(uuid, text, text, text, text, text, uuid, integer), public.college_queue(),
  public.college_decide(uuid, uuid), public.college_import(jsonb), public.profile_get(uuid),
  public.profile_save(uuid, uuid, uuid, text, text, text, text, integer, text)
  from public, anon, authenticated;
grant execute on function
  public.college_json(uuid), public.college_search(text[], uuid),
  public.college_add(uuid, text, text, text, text, text, uuid, integer), public.college_queue(),
  public.college_decide(uuid, uuid), public.college_import(jsonb), public.profile_get(uuid),
  public.profile_save(uuid, uuid, uuid, text, text, text, text, integer, text)
  to service_role;
