-- Add saved collection export format presets
alter table preferences
add column export_formats jsonb default '[]'::jsonb;

comment on column preferences.export_formats is 'Saved collection export format presets';

alter table preferences
add constraint preferences_export_formats_array_check
check (export_formats is null or jsonb_typeof(export_formats) = 'array');
