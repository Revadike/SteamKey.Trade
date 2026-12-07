-- Title matching rewrite: normalized scoring with pg_trgm KNN retrieval.
-- Replaces the previous pgroonga-based search_apps implementation.

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists fuzzystrmatch with schema extensions;

-- Normalize a title for similarity scoring: strip accents, lowercase,
-- replace every non-alphanumeric run with a space, split letter/digit
-- boundaries ("VA11" -> "va 11") and fold multi-character roman numerals to
-- digits ("hades ii" -> "hades 2") before trimming. CJK characters are
-- alphanumeric and therefore preserved.
-- The two-argument unaccent overload is immutable-safe; the dictionary is
-- fixed at install time, which lets this function back a trigram index.
create or replace function public.immutable_unaccent(p_text text)
returns text
immutable parallel safe
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, p_text);
$$ language sql security invoker;

create or replace function public.normalize_app_title(p_title text)
returns text
immutable parallel safe
set search_path = ''
as $$
  with tokenized as (
    select
      regexp_replace(
        regexp_replace(
          regexp_replace(
            lower(public.immutable_unaccent(coalesce(p_title, ''))),
            '[^[:alnum:]]+',
            ' ',
            'g'
          ),
          '([a-z])([0-9])',
          '\1 \2',
          'g'
        ),
        '([0-9])([a-z])',
        '\1 \2',
        'g'
      ) as text
  ),
  tokens as (
    select t.token, t.ord
    from tokenized,
      unnest(string_to_array(trim(tokenized.text), ' ')) with ordinality as t(token, ord)
  )
  select nullif(
    trim(string_agg(coalesce(roman.value, tokens.token), ' ' order by tokens.ord)),
    ''
  )
  from tokens
  left join (
    values
      ('ii', '2'), ('iii', '3'), ('iv', '4'), ('vi', '6'), ('vii', '7'),
      ('viii', '8'), ('ix', '9'), ('xi', '11'), ('xii', '12'), ('xiii', '13'),
      ('xiv', '14'), ('xv', '15'), ('xvi', '16'), ('xvii', '17'),
      ('xviii', '18'), ('xix', '19'), ('xx', '20')
  ) as roman(token, value) on roman.token = tokens.token;
$$ language sql security invoker;

-- Score how well a query matches a single title in the range [0, 1].
-- Exact normalized matches always return 1. Popularity is deliberately not
-- part of this score; it is only used as a tie-breaker when ordering.
create or replace function public.app_title_match_score(p_query text, p_title text)
returns numeric
stable parallel safe
set search_path = public, extensions
as $$
declare
  v_query  text := public.normalize_app_title(p_query);
  v_title  text := public.normalize_app_title(p_title);
  v_qt     text[];
  v_tt     text[];
  v_qn     integer;
  v_tn     integer;
  v_cover  numeric;
begin
  if v_query is null or v_title is null then
    return 0;
  end if;

  if v_query = v_title then
    return 1;
  end if;

  v_qt := string_to_array(v_query, ' ');
  v_tt := string_to_array(v_title, ' ');
  v_qn := cardinality(v_qt);
  v_tn := cardinality(v_tt);

  -- query words are a prefix of the title ("attempt" → "attempt 42").
  -- token ratio keeps the shortest completion first when several titles
  -- share the same prefix ("age of empires 4" beats its DLCs).
  if v_tn >= v_qn and v_tt[1:v_qn] = v_qt then
    return round(least(0.98, 0.90 + 0.08 * v_qn::numeric / v_tn)::numeric, 4);
  end if;

  -- title words are a prefix of the query ("game" ← "game deluxe edition").
  -- kept below full token coverage so a more specific title wins.
  if v_qn >= v_tn and v_qt[1:v_tn] = v_tt then
    return round(least(0.90, 0.74 + 0.08 * v_tn::numeric / v_qn)::numeric, 4);
  end if;

  -- query appears as a whole word or phrase inside the title
  -- ("town" in "infecton town", not "18" in "1874")
  if (' ' || v_title || ' ') like ('% ' || v_query || ' %')
     or (
       position(v_query in v_title) > 0
       and v_query ~ u&'[\3040-\30ff\4e00-\9fff\ac00-\d7af]'
     )
  then
    return round(
      least(0.95, 0.80 + 0.12 * v_qn::numeric / v_tn)::numeric,
      4
    );
  end if;

  -- every query word is present in the title (any word order)
  select count(*)::numeric / v_qn
  into v_cover
  from unnest(v_qt) as qt(token)
  where exists (
    select 1
    from unnest(v_tt) as tt(token)
    where tt.token = qt.token
       or (char_length(qt.token) >= 4 and tt.token like qt.token || '%')
       -- tolerate a single typo inside long words ("ambiences" vs "ambiances")
       or (
         char_length(qt.token) >= 5
         and char_length(tt.token) >= 5
         and extensions.levenshtein_less_equal(qt.token, tt.token, 1) <= 1
       )
  );

  if v_cover = 1 then
    return round(
      least(0.90, 0.80 + 0.10 * v_qn::numeric / v_tn)::numeric,
      4
    );
  end if;

  -- fuzzy fallback: raw trigram similarity, so unrelated titles stay near 0
  return round(similarity(v_query, v_title)::numeric, 4);
end;
$$ language plpgsql security invoker;

-- Search apps by title, falling back to a direct AppID lookup when the
-- query is a plain number. Returns one result set per input query.
create or replace function public.search_apps(
  p_queries  text[],
  p_limit    integer default 20
)
returns table (
  query      text,
  id         integer,
  title      text,
  alt_titles text[],
  header     text,
  type       public.app_type,
  confidence numeric
)
stable
set search_path = public, extensions
as $$
declare
  v_query    text;
  v_clean    text;
  v_is_appid boolean;
begin
  foreach v_query in array coalesce(p_queries, array[]::text[])
  loop
    v_clean := public.normalize_app_title(v_query);
    continue when v_clean is null;

    v_is_appid := v_clean ~ '^[1-9][0-9]{0,9}$';

    return query
    with id_match as (
      select
        a.id,
        a.title,
        a.alt_titles,
        a.header,
        a.type,
        a.wilson_score,
        true as appid_match
      from public.apps a
      where a.id = (case when v_is_appid then v_clean::bigint end)
    ),
    knn_matches as (
      select
        a.id,
        a.title,
        a.alt_titles,
        a.header,
        a.type,
        a.wilson_score,
        false as appid_match
      from public.apps a
      where a.search_text is not null
      -- GiST trigram KNN: returns the closest titles without scanning or
      -- sorting every match, which keeps very common words cheap.
      order by public.normalize_app_title(a.search_text) <-> v_clean
      limit 100
    ),
    candidates as (
      select distinct on (raw.id)
        raw.id,
        raw.title,
        raw.alt_titles,
        raw.header,
        raw.type,
        raw.wilson_score,
        raw.appid_match
      from (
        select * from id_match
        union all
        select * from knn_matches
      ) raw
      order by raw.id, raw.appid_match desc
    ),
    scored as (
      select
        c.id,
        c.title,
        c.alt_titles,
        c.header,
        c.type,
        c.wilson_score,
        c.appid_match,
        case
          when c.appid_match then 1::numeric
          else greatest(
            public.app_title_match_score(v_clean, c.title),
            coalesce(
              (
                select max(public.app_title_match_score(v_clean, alt))
                from unnest(c.alt_titles) as alt
              ),
              0::numeric
            )
          )
        end as confidence
      from candidates c
    ),
    ranked as (
      select
        s.*,
        max(s.confidence) over () as top_confidence
      from scored s
    )
    select
      v_query,
      s.id,
      s.title,
      s.alt_titles,
      s.header,
      s.type,
      s.confidence
    from ranked s
    -- drop noise relative to the best candidate while still allowing
    -- genuinely weak matches when nothing better exists
    where s.confidence >= greatest(0.25, s.top_confidence - 0.45)
    order by
      s.appid_match desc,
      s.confidence desc,
      (s.type = 'game') desc,
      s.wilson_score desc nulls last,
      s.id
    limit p_limit;

  end loop;
end;
$$ language plpgsql security invoker;

-- Accent- and punctuation-insensitive trigram index used for KNN title
-- retrieval. The GiST operator class supports ordered nearest-neighbour
-- scans, so a query can stop after the closest candidates instead of
-- scanning and sorting every match.
create index if not exists idx_apps_search_trgm
  on public.apps using gist (public.normalize_app_title(search_text) gist_trgm_ops)
  where search_text is not null;