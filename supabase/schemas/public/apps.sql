-- Create app type enum
create type app_type as enum (
  'unknown',
  'advertising',
  'application',
  'beta',
  'comic',
  'config',
  'demo',
  'depotonly',
  'dlc',
  'driver',
  'episode',
  'franchise',
  'game',
  'guide',
  'hardware',
  'media',
  'mod',
  'movie',
  'music',
  'plugin',
  'series',
  'shortcut',
  'software',
  'tool',
  'video'
);

-- Create apps table
create table apps (
  id integer primary key,
  change_number integer default null,
  parent_id integer references apps(id) on delete set null default null,
  title text default null,
  alt_titles text[] default null,
  type app_type default 'unknown' not null,
  description text default null,
  developers text[] default null,
  publishers text[] default null,
  tags text[] default null,
  languages text[] default null,
  platforms text[] default null,
  website text default null,
  free boolean default null,
  plus_one boolean default null,
  exfgls boolean default null,
  steamdeck text default null,
  header text default null,
  screenshots text[] default null,
  videos text[] default null,
  positive_reviews integer default null,
  negative_reviews integer default null,
  cards integer default null,
  achievements integer default null,
  bundles integer default null,
  giveaways integer default null,
  libraries integer default null,
  wishlists integer default null,
  tradelists integer default null,
  blacklists integer default null,
  steam_packages integer default null,
  steam_bundles integer default null,
  retail_price numeric default null,
  discounted_price numeric default null,
  market_price numeric default null,
  historical_low numeric default null,
  removed_as text default null,
  removed_at timestamptz default null,
  released_at timestamptz default null,
  updated_at timestamptz default null,
  created_at timestamptz default now(),
  search_text text default null,
  wilson_score numeric default null
);

-- Add table comment
comment on table apps is 'Steam applications with metadata and statistics';

comment on column apps.id is 'Steam AppID';
comment on column apps.change_number is 'Latest Steam change number for the app';
comment on column apps.parent_id is 'Parent app AppID, if applicable';
comment on column apps.title is 'Title of the app';
comment on column apps.alt_titles is 'Other names the app may be known by';
comment on column apps.type is 'Type of Steam application';
comment on column apps.description is 'Description of the app';
comment on column apps.developers is 'Developers of the app';
comment on column apps.publishers is 'Publishers of the app';
comment on column apps.tags is 'Steam tags associated with the app';
comment on column apps.languages is 'Languages supported by the app';
comment on column apps.platforms is 'Platforms the app is available on';
comment on column apps.website is 'Official website of the app';
comment on column apps.free is 'Whether the app is free to play';
comment on column apps.plus_one is 'Whether the app has a +1 effect in libraries';
comment on column apps.exfgls is 'Whether the app is excluded from Steam Family Library Sharing';
comment on column apps.steamdeck is 'Steam Deck compatibility status';
comment on column apps.header is 'Header image URL for the app';
comment on column apps.screenshots is 'Screenshot URLs for the app';
comment on column apps.videos is 'Video URLs for the app';
comment on column apps.positive_reviews is 'Number of positive Steam reviews';
comment on column apps.negative_reviews is 'Number of negative Steam reviews';
comment on column apps.cards is 'Number of trading cards available';
comment on column apps.achievements is 'Number of achievements available';
comment on column apps.bundles is 'Number of bundles containing the app';
comment on column apps.giveaways is 'Number of giveaways containing the app';
comment on column apps.libraries is 'Number of master libraries containing the app';
comment on column apps.wishlists is 'Number of master wishlists containing the app';
comment on column apps.tradelists is 'Number of master tradelists containing the app';
comment on column apps.blacklists is 'Number of master blacklists containing the app';
comment on column apps.steam_packages is 'Number of Steam packages containing the app';
comment on column apps.steam_bundles is 'Number of Steam bundles containing the app';
comment on column apps.retail_price is 'Retail price of the app';
comment on column apps.discounted_price is 'Current discounted price of the app';
comment on column apps.market_price is 'Market price of the app';
comment on column apps.historical_low is 'Historical low price of the app';
comment on column apps.removed_as is 'Reason or category for the app being delisted';
comment on column apps.removed_at is 'When the app was removed from the Steam store';
comment on column apps.released_at is 'Official release date of the app';
comment on column apps.updated_at is 'When the app was last updated';
comment on column apps.created_at is 'When the app was added to the database';
comment on column apps.search_text is 'Normalized title and alternative titles used for search';
comment on column apps.wilson_score is 'Wilson score lower bound derived from review counts';

-- Create trigger function to ensure app exists
create or replace function ensure_app_exists()
returns trigger
set search_path = ''
as $$
declare
  key_value text;
  v_app_id integer;
begin
  -- Convert NEW record to JSONB and pick the first available key.
  key_value := coalesce(to_jsonb(new)->>'app_id', to_jsonb(new)->>'parent_id');

  if key_value is null then
    return new;
  end if;

  v_app_id := key_value::integer;

  -- If the app record does not exist in public.apps, insert a stub record
  if not exists (select 1 from public.apps where id = v_app_id) then
    insert into public.apps (id) values (v_app_id);
  end if;

  return new;
end;
$$ language plpgsql security definer;

comment on function ensure_app_exists() is 'Insert a stub app row when a referencing row names an app that does not exist yet';

-- Create trigger function to handle title changes
create or replace function apps_handle_title_change()
returns trigger
set search_path = ''
as $$
begin
  -- If title changed, append old title to alt_titles
  if new.title != old.title then
    new.alt_titles = array_remove(
      array(
        select distinct unnest(
          array_prepend(
            old.title,
            coalesce(old.alt_titles, array[]::text[])
          )
        )
      ),
      new.title
    );
  end if;
  return new;
end;
$$ language plpgsql security invoker;

comment on function apps_handle_title_change() is 'Append a replaced app title to its alternative titles';

-- Create trigger function to manage collections
create or replace function apps_manage_collections()
returns trigger
set search_path = ''
as $$
declare
  v_item record;
  v_field record;
  v_old_type public.app_type;
  v_old_developers text[];
  v_old_publishers text[];
  v_old_tags text[];
  v_old_languages text[];
  v_old_platforms text[];
  v_old_free boolean := false;
  v_old_plus_one boolean := false;
  v_old_exfgls boolean := false;
  v_old_steamdeck_compatible boolean := false;
  v_old_cards boolean := false;
  v_old_achievements boolean := false;
  v_old_bundles boolean := false;
  v_old_giveaways boolean := false;
  v_old_removed boolean := false;
  v_old_removed_as text;
begin
  if tg_op = 'UPDATE' then
    v_old_type := old.type;
    v_old_developers := old.developers;
    v_old_publishers := old.publishers;
    v_old_tags := old.tags;
    v_old_languages := old.languages;
    v_old_platforms := old.platforms;
    v_old_free := coalesce(old.free is true or old.retail_price = 0, false);
    v_old_plus_one := old.plus_one is true;
    v_old_exfgls := old.exfgls is true;
    v_old_steamdeck_compatible := coalesce(old.steamdeck in ('Playable', 'Verified'), false);
    v_old_cards := coalesce(old.cards > 0, false);
    v_old_achievements := coalesce(old.achievements > 0, false);
    v_old_bundles := coalesce(old.bundles > 0, false);
    v_old_giveaways := coalesce(old.giveaways > 0, false);
    v_old_removed := old.removed_at is not null;
    v_old_removed_as := old.removed_as;

    -- Remove old scalar collections only when the related values changed
    if v_old_type is not null and new.type is distinct from v_old_type then
      perform public.remove_collection_app('type-' || public.slugify(v_old_type::text), new.id);
    end if;

    if v_old_free and not coalesce(new.free is true or new.retail_price = 0, false) then
      perform public.remove_collection_app('free', new.id);
    end if;

    if v_old_plus_one and new.plus_one is not true then
      perform public.remove_collection_app('plus-one', new.id);
    end if;

    if v_old_exfgls and new.exfgls is not true then
      perform public.remove_collection_app('exfgls', new.id);
    end if;

    if v_old_steamdeck_compatible and not coalesce(new.steamdeck in ('Playable', 'Verified'), false) then
      perform public.remove_collection_app('steamdeck', new.id);
    end if;

    if v_old_cards and not coalesce(new.cards > 0, false) then
      perform public.remove_collection_app('with-cards', new.id);
    end if;

    if v_old_achievements and not coalesce(new.achievements > 0, false) then
      perform public.remove_collection_app('with-achievements', new.id);
    end if;

    if v_old_bundles and not coalesce(new.bundles > 0, false) then
      perform public.remove_collection_app('bundled', new.id);
    end if;

    if v_old_giveaways and not coalesce(new.giveaways > 0, false) then
      perform public.remove_collection_app('givenaway', new.id);
    end if;

    if v_old_removed and new.removed_at is null then
      perform public.remove_collection_app('removed', new.id);
    end if;

    if v_old_removed_as is not null and new.removed_as is distinct from v_old_removed_as then
      perform public.remove_collection_app('removed-' || public.slugify(v_old_removed_as), new.id);
    end if;
  end if;

  -- Apply only the array membership changes between old and new values
  for v_field in
    select *
    from (values
      ('developer-', v_old_developers, new.developers, ' (developer)'),
      ('publisher-', v_old_publishers, new.publishers, ' (publisher)'),
      ('tag-', v_old_tags, new.tags, ' (tag)'),
      ('language-', v_old_languages, new.languages, ' (language)'),
      ('platform-', v_old_platforms, new.platforms, ' (platform)')
    ) as f(prefix, old_items, new_items, title_suffix)
  loop
    if v_field.old_items is distinct from v_field.new_items then
      for v_item in
        select distinct slug
        from (
          select public.slugify(x) as slug
          from unnest(coalesce(v_field.old_items, array[]::text[])) as t(x)
        ) old_items
        where slug is not null
          and not exists (
            select 1
            from unnest(coalesce(v_field.new_items, array[]::text[])) as t(x)
            where public.slugify(x) = old_items.slug
          )
      loop
        perform public.remove_collection_app(v_field.prefix || v_item.slug, new.id);
      end loop;

      for v_item in
        select distinct on (slug) slug, value
        from (
          select public.slugify(x) as slug, x as value
          from unnest(coalesce(v_field.new_items, array[]::text[])) as t(x)
        ) new_items
        where slug is not null
          and not exists (
            select 1
            from unnest(coalesce(v_field.old_items, array[]::text[])) as t(x)
            where public.slugify(x) = new_items.slug
          )
        order by slug, value
      loop
        perform public.add_collection_app(
          v_field.prefix || v_item.slug,
          new.id,
          initcap(v_item.value) || v_field.title_suffix
        );
      end loop;
    end if;
  end loop;

  -- Add new scalar collections, skipping values that were already present
  if new.type is not null and v_old_type is distinct from new.type then
    perform public.add_collection_app('type-' || public.slugify(new.type::text), new.id, initcap(new.type::text) || ' (type)');
  end if;

  if coalesce(new.free is true or new.retail_price = 0, false) and not v_old_free then
    perform public.add_collection_app('free', new.id, 'Free');
  end if;

  if new.plus_one is true and not v_old_plus_one then
    perform public.add_collection_app('plus-one', new.id, 'Plus One');
  end if;

  if new.exfgls is true and not v_old_exfgls then
    perform public.add_collection_app('exfgls', new.id, 'Excluded from Library Sharing');
  end if;

  if coalesce(new.steamdeck in ('Playable', 'Verified'), false) and not v_old_steamdeck_compatible then
    perform public.add_collection_app('steamdeck', new.id, 'SteamDeck Compatible');
  end if;

  if coalesce(new.cards > 0, false) and not v_old_cards then
    perform public.add_collection_app('with-cards', new.id, 'With Cards');
  end if;

  if coalesce(new.achievements > 0, false) and not v_old_achievements then
    perform public.add_collection_app('with-achievements', new.id, 'With Achievements');
  end if;

  if coalesce(new.bundles > 0, false) and not v_old_bundles then
    perform public.add_collection_app('bundled', new.id, 'Bundled');
  end if;

  if coalesce(new.giveaways > 0, false) and not v_old_giveaways then
    perform public.add_collection_app('givenaway', new.id, 'Givenaway');
  end if;

  if new.removed_at is not null and not v_old_removed then
    perform public.add_collection_app('removed', new.id, 'Removed');
  end if;

  if new.removed_as is not null and v_old_removed_as is distinct from new.removed_as then
    perform public.add_collection_app('removed-' || public.slugify(new.removed_as), new.id, initcap(new.removed_as));
  end if;

  return new;
end;
$$ language plpgsql security invoker;

comment on function apps_manage_collections() is 'Keep app-derived system collections in sync when app metadata changes';

-- Create trigger function to sync search columns
create or replace function public.apps_sync_search_columns()
returns trigger
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or new.title      is distinct from old.title
     or new.alt_titles is distinct from old.alt_titles
  then
    new.search_text := nullif(trim(
      coalesce(new.title, '') || ' ' ||
      coalesce(array_to_string(new.alt_titles, ' '), '')
    ), '');
  end if;

  if tg_op = 'INSERT'
     or new.positive_reviews is distinct from old.positive_reviews
     or new.negative_reviews is distinct from old.negative_reviews
  then
    new.wilson_score := public.wilson_lower_bound(
      new.positive_reviews,
      new.negative_reviews
    );
  end if;

  return new;
end;
$$ language plpgsql security invoker;

comment on function apps_sync_search_columns() is 'Refresh normalized search text and Wilson score when an app title or review counts change';

-- Create function to return app metadata dump
create or replace function get_apps_metadata()
returns jsonb
set search_path = ''
as $$
declare
  result jsonb;
begin
  if current_user != 'service_role' then
    raise exception 'access denied: service_role required';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'header', a.header,
      'title', a.title,
      'alt_titles', a.alt_titles
    )
    order by a.id
  )
  into result
  from public.apps a
  where a.title is not null;

  return result;
end;
$$ language plpgsql security invoker;

comment on function get_apps_metadata() is 'Return a compact JSON metadata dump of titled apps for service_role callers';

-- Create function to search apps with configurable weights
create or replace function public.wilson_lower_bound(
  p_positive integer,
  p_negative integer,
  p_z        numeric default 1.96
)
returns numeric
immutable parallel safe
set search_path = ''
as $$
declare
  v_n integer;
  v_p numeric;
begin
  v_n := coalesce(p_positive, 0) + coalesce(p_negative, 0);
  if v_n = 0 then
    return null;
  end if;
  v_p := coalesce(p_positive, 0)::numeric / v_n;
  return (
    v_p + (p_z ^ 2) / (2.0 * v_n)
    - p_z * sqrt(
        (v_p * (1.0 - v_p) + (p_z ^ 2) / (4.0 * v_n)) / v_n
      )
  ) / (1.0 + (p_z ^ 2) / v_n);
end;
$$ language plpgsql security invoker;

comment on function wilson_lower_bound(integer, integer, numeric) is 'Compute the Wilson score lower bound for a positive and negative review count';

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

comment on function immutable_unaccent(text) is 'Remove accents with a fixed dictionary so the result can back an immutable index';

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

comment on function normalize_app_title(text) is 'Normalize an app title for search by folding accents, punctuation, digit boundaries, and roman numerals';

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

comment on function app_title_match_score(text, text) is 'Score how well a normalized query matches a single title between 0 and 1';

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

comment on function search_apps(text[], integer) is 'Search apps by title for each query and return ranked matches with confidence scores';

-- Create function as a convenience wrapper for searching a single query
create or replace function public.search_app(
  p_query  text,
  p_limit  integer default 20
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
  select * from public.search_apps(array[p_query], p_limit);
$$ language sql security invoker;

comment on function search_app(text, integer) is 'Search apps for a single query and return ranked matches with confidence scores';

-- Create triggers
create trigger apps_ensure_parent_exists
before insert on apps
for each row
execute function ensure_app_exists();

create trigger apps_handle_title_change_trigger
before update of title on apps
for each row
execute function apps_handle_title_change();

create trigger apps_manage_collections_trigger
after insert or update of
  type,
  developers,
  publishers,
  tags,
  languages,
  platforms,
  free,
  retail_price,
  plus_one,
  exfgls,
  steamdeck,
  cards,
  achievements,
  bundles,
  giveaways,
  removed_at,
  removed_as
on apps
for each row
execute function apps_manage_collections();

create trigger apps_sync_search_columns_trigger
before insert or update of title, alt_titles, positive_reviews, negative_reviews
on public.apps
for each row
execute function public.apps_sync_search_columns();

-- Create indexes
-- Accent- and punctuation-insensitive trigram index used for KNN title
-- retrieval. The GiST operator class supports ordered nearest-neighbour
-- scans, so a query can stop after the closest candidates instead of
-- scanning and sorting every match.
create index if not exists idx_apps_search_trgm
  on public.apps using gist (public.normalize_app_title(search_text) gist_trgm_ops)
  where search_text is not null;

create index if not exists idx_apps_wilson_score
  on public.apps (wilson_score desc nulls last);

-- Add date management triggers
create trigger apps_update_dates
before update on apps
for each row
execute function update_dates();

create trigger apps_insert_dates
before insert on apps
for each row
execute function insert_dates();

-- Enable RLS
alter table apps enable row level security;

-- Allow read access for all users
create policy apps_select on apps
for select
to authenticated, anon
using (true);

-- Disallow creation for all users
-- Disallow update for all users
-- Disallow deletion for all users
