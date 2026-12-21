-- The college search, with the real list in it (54,000 rows): an index, the best match first,
-- and 20 answers instead of 8. Run after 002 in the SQL Editor. Running it twice changes nothing.

-- Every word a college can be found by. A tsvector only for its index: nothing here guesses at
-- grammar, the words are ours (searchText in server/lib/db/profiles.ts).
create index if not exists colleges_words on public.colleges
  using gin (array_to_tsvector(string_to_array(search, ' ')));

-- Each typed word has to be the start of a word. "create or replace" keeps who may run it (001).
create or replace function public.college_search(p_words text[], p_account uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.college_json(hit.id) order by hit.place), '[]'::jsonb)
  from (
    select c.id, row_number() over (
             order by (c.kind = 'university') desc,
                      (p_words <@ string_to_array(c.search, ' ')) desc,            -- whole words: "du" is Delhi before Durga
                      (c.name_key like array_to_string(p_words, ' ') || '%') desc,
                      (p_words <@ string_to_array(c.name_key, ' ')) desc,          -- in the name, not only the place
                      char_length(c.name), c.name, c.id) as place
    from public.colleges c
    where array_to_tsvector(string_to_array(c.search, ' '))
          @@ (select string_agg(quote_literal(w) || ':*', ' & ')::tsquery from unnest(p_words) w)
      and (c.status = 'listed' or c.suggested_by = p_account)
    order by place
    limit 20
  ) hit
$$;
