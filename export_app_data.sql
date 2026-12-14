-- Export the tables the 3D viewer needs to Parquet in app/data/, plus counts.json for tools/check_app.mjs.
-- Run from the repository root after build_nlog_db.sql:
--   mkdir -p app/data && duckdb -no-agent -readonly nlog_boreholes.duckdb < export_app_data.sql
-- Positions and TV depths come from the database (interpolated there); this script only reprojects and selects.
-- Browser rules: no GEOMETRY (DuckDB-WASM loads no spatial extension); lon/lat in EPSG:4326;
-- z = -(true vertical depth below NAP) in metres, positive up: the value the app draws. Depths below NAP: -z.
-- Keep dates last to preserve the existing sampling order.
-- oid: row number ordered by the whole row, so presets that sample by oid reproduce across exports.
load spatial;
SET geometry_always_xy = true;

create or replace temp macro lon(g) as ST_X(ST_Transform(g::GEOMETRY('EPSG:32631'), 'EPSG:4326'));
create or replace temp macro lat(g) as ST_Y(ST_Transform(g::GEOMETRY('EPSG:32631'), 'EPSG:4326'));

-- Survey stations; stations without offsets (null geom) or without a depth are dropped.
create temp table st as
select NITG_NR as nitg_nr, AH_DEPTH as ah, LAST_UPDATED as last_updated, -TV_DEPTH_NAP as z, lon(geom) as lon, lat(geom) as lat
from deviation where geom is not null and TV_DEPTH_NAP is not null;

copy (
  select row_number() over (order by w.NITG_NR) as oid, w.NITG_NR as nitg_nr, w.UWI as uwi, w.WELLBORE as wellbore,
         lon(w.geom) as lon, lat(w.geom) as lat, ST_X(w.geom) as east_m, ST_Y(w.geom) as north_m, coalesce(s.n_stations, 0) as n_stations, s.max_ah, s.max_tv
  from wellbore w
  left join (select nitg_nr, count(*) as n_stations, max(ah) as max_ah, -min(z) as max_tv from st group by 1) s
    on s.nitg_nr = w.NITG_NR
) to 'app/data/wellbore.parquet' (format parquet, compression zstd);

copy (select nitg_nr, ah, z, lon, lat, last_updated from st order by nitg_nr, ah)
  to 'app/data/station.parquet' (format parquet, compression zstd);

-- Well paths for drawing: every 10th station plus first and last, wellbores with >= 2 stations.
copy (
  select nitg_nr, ah, z, lon, lat from (
    select *, row_number() over (partition by nitg_nr order by ah) as rn, count(*) over (partition by nitg_nr) as n from st)
  where n >= 2 and (rn = 1 or rn = n or rn % 10 = 0)
  order by nitg_nr, ah
) to 'app/data/path.parquet' (format parquet, compression zstd);

copy (
  select row_number() over (order by t) as oid, t.* from (
    select NITG_NR as nitg_nr, WELLBORE as wellbore, STRAT_UNIT_CD as unit_cd, STRAT_UNIT_NM as unit_nm,
           TOP_AH as top_ah, BOTTOM_AH as bottom_ah, -TV_TOP_NAP as z, TV_BOTTOM_NAP as tv_bottom,
           lon(geom) as lon, lat(geom) as lat, lon(geom_bottom) as lon_bottom, lat(geom_bottom) as lat_bottom,
           LAST_UPDATED as last_updated
    from stratigraphy where geom is not null and geom_bottom is not null) t
) to 'app/data/stratigraphy.parquet' (format parquet, compression zstd);

copy (
  select row_number() over (order by t) as oid, t.* from (
    select NITG_NR as nitg_nr, SHORT_NM as wellbore, DEPTH as ah, POROSITY as porosity, HOR_PERMEABILITY as perm_h,
           VERT_PERMEABILITY as perm_v, GRAIN_DENSITY as grain_density, STRAT_UNIT_CD as unit_cd, STRAT_UNIT_NM as unit_nm,
           -TV_DEPTH_NAP as z, lon(geom) as lon, lat(geom) as lat,
           LAB_REPORT_DATE as lab_report_date
    from porosity_permeability) t
) to 'app/data/poroperm.parquet' (format parquet, compression zstd);

copy (
  select row_number() over (order by t) as oid, t.* from (
    select NITG_NR as nitg_nr, SHORT_NM as wellbore, TOP_DEPTH as ah, SAMPLE_TYPE_NM as sample_type,
           PARAMETER_AND_UNIT as parameter, try_cast(VALUE as DOUBLE) as value,
           -TV_DEPTH_NAP as z, lon(geom) as lon, lat(geom) as lat,
           MEASUREMENT_DATE as measurement_date
    from rock_eval) t
) to 'app/data/rock_eval.parquet' (format parquet, compression zstd);

copy (
  select row_number() over (order by t) as oid, t.* from (
    select NITG_NR as nitg_nr, SHORT_NM as wellbore, TOP_DEPTH as ah, SAMPLE_TYPE_NM as sample_type,
           PARAMETER_AND_UNIT as parameter, try_cast(VALUE as DOUBLE) as value,
           -TV_DEPTH_NAP as z, lon(geom) as lon, lat(geom) as lat,
           MEASUREMENT_DATE as measurement_date
    from vitrinite) t
) to 'app/data/vitrinite.parquet' (format parquet, compression zstd);

-- Gas samples without a depth keep z = NULL (not drawn); inventing a depth would mislead.
copy (
  select row_number() over (order by t) as oid, t.* from (
    select w.NITG_NR as nitg_nr, g.SHORT_NM as wellbore, g.UPPER_DEPTH::DOUBLE as ah, g.FORMATION as formation,
           g.GAS_COMP_TYPE as unit,
           try_cast(g.METHANE as DOUBLE) as methane, try_cast(g.ETHANE as DOUBLE) as ethane,
           try_cast(g.PROPANE as DOUBLE) as propane, try_cast(g.N2 as DOUBLE) as n2,
           try_cast(g.CO2 as DOUBLE) as co2, try_cast(g.H2S as DOUBLE) as h2s, try_cast(g.HE as DOUBLE) as he,
           -g.TV_DEPTH_NAP as z, lon(g.geom) as lon, lat(g.geom) as lat,
           g.SAMPLING_DATE as sampling_date, g.ANALYSIS_DATE as analysis_date
    from gas_composition g left join wellbore w on w.UWI = g.UWI) t
) to 'app/data/gas.parquet' (format parquet, compression zstd);

-- Expected row counts for the browser check.
copy (
  select (select count(*) from read_parquet('app/data/wellbore.parquet')) as wellbore,
         (select count(*) from read_parquet('app/data/station.parquet')) as station,
         (select count(*) from read_parquet('app/data/path.parquet')) as path,
         (select count(*) from read_parquet('app/data/stratigraphy.parquet')) as stratigraphy,
         (select count(*) from read_parquet('app/data/poroperm.parquet')) as poroperm,
         (select count(*) from read_parquet('app/data/rock_eval.parquet')) as rock_eval,
         (select count(*) from read_parquet('app/data/vitrinite.parquet')) as vitrinite,
         (select count(*) from read_parquet('app/data/gas.parquet')) as gas
) to 'app/data/counts.json' (format json);
