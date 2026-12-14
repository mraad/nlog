// Saved queries run directly in the viewer. Keep each question paired with its editable SQL.
export const questions = {
  'Maps': {
    'Which wells east of 6.8° E exceed 2 km TVD?': `SELECT wellbore, lon, lat, 0 AS z, max_tv AS value
FROM wellbore
WHERE lon > 6.8 AND max_tv > 2000`,
    'Which other wells are within 25 km of A05-01?': `SELECT a.wellbore, a.lon, a.lat, 0 AS z
FROM wellbore a CROSS JOIN wellbore b
WHERE b.wellbore = 'A05-01'
  AND a.nitg_nr <> b.nitg_nr
  AND (a.east_m - b.east_m)^2 + (a.north_m - b.north_m)^2 <= 25000^2`,
    'Where does Rock-Eval TOC exceed 5%?': `SELECT wellbore, lon, lat, z, value
FROM rock_eval
WHERE parameter = 'totaal organisch koolstof [%]' AND value > 5`,
    'Which wells have at least five gas samples?': `SELECT w.wellbore, w.lon, w.lat, 0 AS z, count(*) AS value
FROM wellbore w JOIN gas USING (nitg_nr)
GROUP BY ALL HAVING count(*) >= 5`,
    'Where is methane above 90 below 3 km NAP?': `SELECT wellbore, lon, lat, z, unit, methane AS value
FROM gas
WHERE methane > 90 AND z < -3000`,
    'Which wells have no usable stations?': `SELECT wellbore, lon, lat, 0 AS z
FROM wellbore
WHERE n_stations = 0`,
  },
  'Depth and geology': {
    'How many stations are below 4,200 m NAP?': `SELECT count(*) AS stations
FROM station WHERE z < -4200`,
    'How many wells pass 3,500 m TVD before 4,000 m along hole?': `SELECT count(DISTINCT nitg_nr) AS wells
FROM station WHERE z < -3500 AND ah < 4000`,
    'How many Chalk intervals exceed 300 m vertically?': `SELECT count(*) AS intervals
FROM stratigraphy
WHERE unit_cd LIKE 'CK%' AND tv_bottom + z > 300`,
    'How many Rotliegend intervals exceed 200 m along hole?': `SELECT count(*) AS intervals
FROM stratigraphy
WHERE unit_cd LIKE 'RO%' AND bottom_ah - top_ah > 200`,
    'How many wells are over 25% longer than their TVD?': `SELECT count(*) AS wells
FROM wellbore WHERE max_ah > 1.25 * max_tv`,
    'What is the mean depth of gas samples below NAP?': `SELECT round(avg(-z), 2) AS mean_depth_m
FROM gas WHERE z IS NOT NULL`,
  },
  'Well locations': {
    'How far apart are AKM-01 and L10-07?': `SELECT round(sqrt((a.east_m - b.east_m)^2 +
                  (a.north_m - b.north_m)^2) / 1000, 2) AS distance_km
FROM wellbore a CROSS JOIN wellbore b
WHERE a.wellbore = 'AKM-01' AND b.wellbore = 'L10-07'`,
    'How many wells are 15–35 km from AKM-01?': `SELECT count(*) AS wells
FROM wellbore a CROSS JOIN wellbore b
WHERE b.wellbore = 'AKM-01'
  AND (a.east_m - b.east_m)^2 + (a.north_m - b.north_m)^2
      BETWEEN 15000^2 AND 35000^2`,
    'How many wells lie west of 4° E and south of 53° N?': `SELECT count(*) AS wells
FROM wellbore WHERE lon < 4 AND lat < 53`,
    'How many wells lie in 4.5–5.5° E, 52–53° N?': `SELECT count(*) AS wells
FROM wellbore
WHERE lon BETWEEN 4.5 AND 5.5 AND lat BETWEEN 52 AND 53`,
    'Which wellhead is farthest north?': `SELECT wellbore, lat AS latitude, lon AS longitude
FROM wellbore ORDER BY lat DESC, wellbore LIMIT 1`,
    'Which wellhead is farthest west?': `SELECT wellbore, lon AS longitude, lat AS latitude
FROM wellbore ORDER BY lon, wellbore LIMIT 1`,
  },
  'Dates and sampling': {
    'How many gas samples were collected since 2000?': `SELECT count(*) AS samples
FROM gas WHERE sampling_date >= DATE '2000-01-01'`,
    'How many gas samples took over 30 days to analyse?': `SELECT count(*) AS samples
FROM gas WHERE analysis_date - sampling_date > 30`,
    'What is the median gas analysis delay in days?': `SELECT median(analysis_date - sampling_date) AS days
FROM gas WHERE analysis_date >= sampling_date`,
    'How many Rock-Eval readings date from the 1990s?': `SELECT count(*) AS readings
FROM rock_eval WHERE year(measurement_date) BETWEEN 1990 AND 1999`,
    'How many wells had vitrinite tests in 2004?': `SELECT count(DISTINCT nitg_nr) AS wells
FROM vitrinite WHERE year(measurement_date) = 2004`,
    'How many wells had gas samples before and since 1980?': `SELECT count(*) AS wells FROM (
  SELECT nitg_nr FROM gas GROUP BY nitg_nr
  HAVING min(sampling_date) < DATE '1980-01-01'
     AND max(sampling_date) >= DATE '1980-01-01'
)`,
  },
  'Samples and well records': {
    'What is the mean methane reading by unit?': `SELECT unit, round(avg(methane), 2) AS mean_methane
FROM gas WHERE methane IS NOT NULL AND unit IS NOT NULL
GROUP BY unit ORDER BY unit`,
    'What is median porosity where horizontal permeability exceeds 100 mD?': `SELECT median(porosity) AS median_porosity_pct
FROM poroperm WHERE perm_h > 100`,
    'How many Rock-Eval TOC readings exceed 2%?': `SELECT count(*) AS readings
FROM rock_eval
WHERE parameter = 'totaal organisch koolstof [%]' AND value > 2`,
    'How many wells have both gas and vitrinite records?': `SELECT count(*) AS wells FROM (
  SELECT nitg_nr FROM gas
  INTERSECT SELECT nitg_nr FROM vitrinite
)`,
    'How many wells have all four sample types?': `SELECT count(*) AS wells FROM (
  SELECT nitg_nr FROM gas
  INTERSECT SELECT nitg_nr FROM poroperm
  INTERSECT SELECT nitg_nr FROM rock_eval
  INTERSECT SELECT nitg_nr FROM vitrinite
)`,
    'How many wells have over 100 stations but fewer than 20 path vertices?': `SELECT count(*) AS wells FROM wellbore w
WHERE w.n_stations > 100
  AND (SELECT count(*) FROM path p WHERE p.nitg_nr = w.nitg_nr) < 20`,
  },
};
