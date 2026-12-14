-- Checks for nlog_boreholes.duckdb. Run: duckdb -no-agent -readonly nlog_boreholes.duckdb < verify_nlog_db.sql
-- Checks 1-5 print numbers to compare with CLAUDE.md; checks 6–8 fail the run (non-zero exit) on a broken build.
.bail on
-- Expected values (2026-09-23 release) are in CLAUDE.md, section "Verified results".
load spatial;
SET geometry_always_xy = true;

-- 1. Every geometry column must be GEOMETRY('EPSG:32631').
select table_name, column_name, data_type from information_schema.columns
where data_type ilike 'geometry%' order by 1, 2;

-- 2. Row counts (CSV lines minus header) and rows that have geometry.
select 'deviation' t, count(*) n, count(geom) with_geom from deviation union all
select 'wellbore', count(*), count(geom) from wellbore union all
select 'stratigraphy', count(*), count(geom) from stratigraphy union all
select 'porosity_permeability', count(*), count(geom) from porosity_permeability union all
select 'rock_eval', count(*), count(geom) from rock_eval union all
select 'vitrinite', count(*), count(geom) from vitrinite union all
select 'gas_composition', count(*), count(geom) from gas_composition;

-- 3. CRS cross-check: reproject the RD and ED50 wellhead columns to EPSG:32631 and
--    measure the distance to geom (built from the WGS84 UTM31 columns). Expect metres, not km.
create temp table crs_distances as
select 'RD->32631' as chk, ST_Distance(geom, ST_Transform(ST_Point(X_SURFACE_RD, Y_SURFACE_RD)::GEOMETRY('EPSG:28992'), 'EPSG:32631')) dd
from wellbore join (select distinct NITG_NR, X_SURFACE_RD, Y_SURFACE_RD from deviation) using (NITG_NR)
union all
select 'ED50->32631' as chk, ST_Distance(geom, ST_Transform(ST_Point(X_SURFACE_UTM31_ED50, Y_SURFACE_UTM31_ED50)::GEOMETRY('EPSG:23031'), 'EPSG:32631')) dd
from wellbore join (select distinct NITG_NR, X_SURFACE_UTM31_ED50, Y_SURFACE_UTM31_ED50 from deviation) using (NITG_NR);
select chk, round(median(dd), 2) median_m, round(quantile_cont(dd, 0.99), 2) p99_m, round(max(dd), 1) max_m
from crs_distances group by chk order by chk desc;

-- 4. Spot check in lon/lat: A05-01 is far north offshore (~3.52E 55.68N), AKM-01 onshore Friesland.
select WELLBORE, ST_AsText(ST_Transform(geom, 'EPSG:4326')) lonlat from wellbore
where WELLBORE in ('A05-01', 'AKM-01', 'L10-07') order by 1;

-- 5. Sample depths are along-hole: in deviated wells (top AH and TV differ by > 50 m), poroperm TOP_STRAT
--    should match stratigraphy TOP_AH, not TV_TOP_NAP. Expect match_ah ≈ n and match_tv = 0.
select count(*) n,
  count(*) filter (where abs(p.TOP_STRAT - s.TOP_AH) < 1) match_ah,
  count(*) filter (where abs(p.TOP_STRAT - s.TV_TOP_NAP) < 1) match_tv
from (select distinct NITG_NR, TOP_STRAT, STRAT_UNIT_CD from porosity_permeability where TOP_STRAT is not null) p
join stratigraphy s on s.NITG_NR = p.NITG_NR and s.STRAT_UNIT_CD = p.STRAT_UNIT_CD
where abs(s.TOP_AH - s.TV_TOP_NAP) > 50;

-- 6. Assertions. error() stops the run with a non-zero exit (.bail on above).
-- 6a. Keep samples without brackets. Test each placement rule independently.
create temp table chk_stn as
select NITG_NR, AH_DEPTH as ah, TV_DEPTH_NAP as tv, geom from deviation
where geom is not null and TV_DEPTH_NAP is not null;
create temp table chk_smp as
select NITG_NR, DEPTH::DOUBLE as ah, TV_DEPTH_NAP as tv, geom from porosity_permeability union all
select NITG_NR, TOP_DEPTH, TV_DEPTH_NAP, geom from rock_eval union all
select NITG_NR, TOP_DEPTH, TV_DEPTH_NAP, geom from vitrinite union all
select w.NITG_NR, g.UPPER_DEPTH, g.TV_DEPTH_NAP, g.geom from gas_composition g left join wellbore w on w.UWI = g.UWI;

create temp table placements as
select case when s.ah is null then 'no depth'
            when a.ah is null and b.ah is null then 'no stations'
            when a.ah is null or b.ah is null then 'outside'
            else 'bracketed' end as kind,
       case kind when 'no depth' then s.tv is null and ST_Equals(s.geom, w.geom)
            when 'no stations' then s.tv = s.ah and ST_Equals(s.geom, w.geom)
            when 'outside' then
              ST_Equals(s.geom, coalesce(a.geom, b.geom)) and
              abs(s.tv - (coalesce(a.tv, b.tv) + s.ah - coalesce(a.ah, b.ah))) <= 0.01
            else s.geom is not null and s.tv between least(a.tv,b.tv)-0.01 and greatest(a.tv,b.tv)+0.01
       end as valid
from chk_smp s
asof left join chk_stn a on a.NITG_NR = s.NITG_NR and a.ah <= s.ah
asof left join chk_stn b on b.NITG_NR = s.NITG_NR and b.ah >= s.ah
left join wellbore w on w.NITG_NR = s.NITG_NR;

select kind, count(*) as samples, count(*) filter(where valid is not true) as bad
from placements group by kind order by kind;
select case when count(*) <> 271214
  or count(*) filter(where kind = 'bracketed') <> 266709
  or count(*) filter(where kind = 'outside') <> 3857
  or count(*) filter(where kind = 'no depth') <> 648
  or count(*) filter(where kind = 'no stations') <> 0
  or count(*) filter(where valid is not true) > 0
  then error('Unexpected sample coverage or placement')
  else 'ok: all samples checked' end as check_6a from placements;

-- 6b. Wellheads reprojected from RD and from ED50 must land within 5 m of geom.
select case when worst > 5 then error('CRS cross-check: worst wellhead ' || round(worst, 1) || ' m from geom')
            else 'ok: RD and ED50 wellheads within ' || round(worst, 1) || ' m' end as check_6b
from (select max(dd) as worst from crs_distances);

-- 7. Check day/month order and century against the 2026-09-23 release.
with dates(d) as (
  select LAST_UPDATED from deviation union all select LAST_UPDATED from stratigraphy union all
  select LAB_REPORT_DATE from porosity_permeability union all select MEASUREMENT_DATE from rock_eval union all
  select MEASUREMENT_DATE from vitrinite union all select SAMPLING_DATE from gas_composition union all
  select ANALYSIS_DATE from gas_composition
)
select case when count(d) = 1490563 and min(d) >= date '1927-01-01' and max(d) <= date '2026-09-23'
  and (select count(*) from deviation where LAST_UPDATED = date '2026-03-30') = 258341
  then 'ok: dates in release range' else error('Unexpected date coverage or format') end as check_7 from dates;

-- 8. Stop if any gas record has an unknown or restricted flag.
select case when count(*) = 1427 and count(*) filter(where CONFIDENTIALITY_BLN is distinct from 'N') = 0
  then 'ok: 1427 gas records marked N'
  else error('Review gas record count and confidentiality flags before export') end as check_8
from gas_composition;
