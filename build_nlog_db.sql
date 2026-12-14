-- Build nlog_boreholes.duckdb from the NLOG "thematische data boringen" CSVs.
-- Run from the repository root:  duckdb -no-agent nlog_boreholes.duckdb < build_nlog_db.sql
-- Geometry CRS: EPSG:32631 (WGS 84 / UTM 31N), taken directly from the *_UTM31_WGS84 columns.
-- The ED50 (EPSG:23031) and RD (EPSG:28992) columns are kept as plain numbers.
install spatial; load spatial;
SET geometry_always_xy = true;  -- also in ~/.duckdbrc; DuckDB 2.0 refuses ST_Transform without it

create temp macro release_date() as date '2026-09-23';
create temp macro nlog(f) as table
  select * from read_csv('thematische_data_boringen/nlog_' || f || '_' || strftime(release_date(), '%Y%m%d') || '.csv',
                         delim=';', decimal_separator=',', header=true, sample_size=-1,
                         auto_type_candidates=['BOOLEAN','BIGINT','DOUBLE','VARCHAR']);

-- Two-digit years belong to the century ending in the source release year.
create temp macro nlog_date(d) as
  strptime(left(d, 6) || (year(release_date()) - ((year(release_date()) - right(d, 2)::int) % 100)), '%d-%m-%Y')::date;

-- Deviation survey stations: station XY = surface XY + DX/DY offset.
create or replace table deviation as
select * replace (nlog_date(LAST_UPDATED) as LAST_UPDATED), ST_Point(X_SURFACE_UTM31_WGS84 + DX_UTM31_WGS84,
                   Y_SURFACE_UTM31_WGS84 + DY_UTM31_WGS84)::GEOMETRY('EPSG:32631') as geom
from nlog('dirstelsel');

-- One row per wellbore: surface location (wellhead).
create or replace table wellbore as
select NITG_NR, any_value(UWI) as UWI, any_value(WELLBORE) as WELLBORE,
       count(*) as n_stations, max(AH_DEPTH) as max_ah_depth,
       any_value(ST_Point(X_SURFACE_UTM31_WGS84, Y_SURFACE_UTM31_WGS84))::GEOMETRY('EPSG:32631') as geom
from deviation group by NITG_NR;

-- Stratigraphy: geom = XY at top of unit, geom_bottom = XY at bottom.
create or replace table stratigraphy as
select * replace (nlog_date(LAST_UPDATED) as LAST_UPDATED), ST_Point(X_TOP_UTM31_WGS84, Y_TOP_UTM31_WGS84)::GEOMETRY('EPSG:32631') as geom,
          ST_Point(X_BOTTOM_UTM31_WGS84, Y_BOTTOM_UTM31_WGS84)::GEOMETRY('EPSG:32631') as geom_bottom
from nlog('stratstelsel');

-- Sample tables have no coordinates: place each sample on the well path at its along-hole depth
-- (sample depths are along-hole: see check 5 in verify_nlog_db.sql). One interpolation for all four tables:
-- between the stations just above (a) and below (b), linear in along-hole depth; beyond the first or last
-- station the well continues vertically. No depth or no stations: wellhead geom, TV_DEPTH_NAP = depth.
create or replace temp macro lerp(t, a_ah, a_v, b_ah, b_v) as
  case when a_ah is null then b_v when b_ah is null or b_ah = a_ah then a_v
       else a_v + (t - a_ah) / (b_ah - a_ah) * (b_v - a_v) end;
create or replace temp macro lerp_tv(t, a_ah, a_tv, b_ah, b_tv) as
  case when a_ah is null then b_tv - (b_ah - t) when b_ah is null then a_tv + (t - a_ah)
       else lerp(t, a_ah, a_tv, b_ah, b_tv) end;

create temp table stn as
select NITG_NR, AH_DEPTH as ah, TV_DEPTH_NAP as tv,
       ST_X(geom) as x, ST_Y(geom) as y
from deviation where geom is not null and TV_DEPTH_NAP is not null;  -- 2 stations (well MS-BTR) have no depth

create temp table raw_pp as select * replace (nlog_date(LAB_REPORT_DATE) as LAB_REPORT_DATE) from nlog('poroperm');
create temp table raw_re as select * replace (nlog_date(MEASUREMENT_DATE) as MEASUREMENT_DATE) from nlog('rockeval');
create temp table raw_vr as select * replace (nlog_date(MEASUREMENT_DATE) as MEASUREMENT_DATE) from nlog('vitriniet');
create temp table raw_gc as select * replace (nlog_date(SAMPLING_DATE) as SAMPLING_DATE, nlog_date(ANALYSIS_DATE) as ANALYSIS_DATE) from nlog('gascompos');

-- Gas composition has only UWI (no NITG_NR); UWI is unique per wellbore in the survey data.
create temp table samp as
select 'pp' as src, rowid as rid, NITG_NR as nitg, DEPTH::DOUBLE as ah from raw_pp union all
select 're', rowid, NITG_NR, TOP_DEPTH from raw_re union all
select 'vr', rowid, NITG_NR, TOP_DEPTH from raw_vr union all
select 'gc', g.rowid, w.NITG_NR, g.UPPER_DEPTH from raw_gc g left join wellbore w on w.UWI = g.UWI;

create temp table pos as
select s.src, s.rid,
       coalesce(ST_Point(lerp(s.ah, a.ah, a.x, b.ah, b.x), lerp(s.ah, a.ah, a.y, b.ah, b.y))::GEOMETRY('EPSG:32631'), w.geom) as geom,
       coalesce(lerp_tv(s.ah, a.ah, a.tv, b.ah, b.tv), s.ah) as TV_DEPTH_NAP
from samp s
asof left join stn a on a.NITG_NR = s.nitg and a.ah <= s.ah
asof left join stn b on b.NITG_NR = s.nitg and b.ah >= s.ah
left join wellbore w on w.NITG_NR = s.nitg;

create or replace table porosity_permeability as select r.*, p.TV_DEPTH_NAP, p.geom from raw_pp r join pos p on p.src = 'pp' and p.rid = r.rowid;
create or replace table rock_eval as select r.*, p.TV_DEPTH_NAP, p.geom from raw_re r join pos p on p.src = 're' and p.rid = r.rowid;
create or replace table vitrinite as select r.*, p.TV_DEPTH_NAP, p.geom from raw_vr r join pos p on p.src = 'vr' and p.rid = r.rowid;
create or replace table gas_composition as select r.*, p.TV_DEPTH_NAP, p.geom from raw_gc r join pos p on p.src = 'gc' and p.rid = r.rowid;
