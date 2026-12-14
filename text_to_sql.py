"""Shared NLOG translation prompt, model request and read-only SQL checks."""
import json
import re
from pathlib import Path

import duckdb

DATA = Path(__file__).resolve().parent / "app" / "data"
CHAT_URL = "http://127.0.0.1:18103/v1/chat/completions"


def schema():
    tables = json.loads((DATA / "counts.json").read_text())
    if not isinstance(tables, dict) or not tables or not all(re.fullmatch("[a-z][a-z0-9_]*", t) for t in tables):
        raise ValueError("Invalid table names in counts.json")
    for name in sorted(tables):
        path = DATA / f"{name}.parquet"
        table = duckdb.read_parquet(str(path))
        fields = ", ".join(f"{k} {t}" for k, t in zip(table.columns, table.types))
        yield f"{name}({fields})"


PROMPT = """Translate one question into one read-only DuckDB SELECT. Return only SQL without markdown.
Use only this schema, join by nitg_nr. No spatial extension, external data, recursive queries or commands.
""" + "\n".join(schema()) + """
For maps and individual records always include lon, lat (degrees), z (metres above NAP).
For wellheads use 0 AS z. wellbore.max_tv is depth positive down in metres, max_ah is along-hole.
Depth below NAP in metres = -z. Deeper than D metres means z < -D. Positive depth = -z.
Stratigraphy top elevation is z, bottom depth positive down is tv_bottom. Vertical thickness = tv_bottom + z.
Compare elevations using z only. Shallowest top is max(z), deepest sample is min(z). Never compare z to along-hole depths.
Each stratigraphy row is one interval. For interval counts use count(*) and a row-level WHERE, without grouping.
For two different named wellheads CROSS JOIN wellbore a and wellbore b. For distance between wellheads use sqrt((a.east_m-b.east_m)^2 + (a.north_m-b.north_m)^2) in metres.
For samples use actual z even when NULL. Alias the plotted number AS value or label AS category.
For totals, counts and grouped statistics omit coordinates unless requested per location.
Subtract DATE columns directly to get days. DuckDB has no julianday().
Count wells by distinct nitg_nr. A total count returns a single row, never GROUP BY in the outer query.
At a station, apply ALL conditions to ONE row. Example: SELECT count(DISTINCT nitg_nr) FROM station WHERE z < -2000 AND ah < 2500. Never INTERSECT station filters.
Only for different rows (e.g. two different stratigraphic units) use SELECT count(*) FROM (SELECT nitg_nr FROM ... WHERE ... INTERSECT SELECT nitg_nr FROM ... WHERE ...).
To count groups meeting a threshold, SELECT count(*) FROM (SELECT ... GROUP BY ... HAVING ...).
wellbore.n_stations counts usable survey stations. Each path row is one exported vertex.
For a total number of wells filtered by a child row count, use a correlated count, including zero matches:
SELECT count(*) FROM wellbore w WHERE (SELECT count(*) FROM path p WHERE p.nitg_nr=w.nitg_nr) < 5
For methane averages group by gas.unit (mol%, vol%, %). Do not combine measurement bases.
Dates are nullable. last_updated is metadata. No drilling dates. Never invent missing fields.
Chalk unit_cd LIKE 'CK%', Rotliegend LIKE 'RO%', TOC parameter = 'totaal organisch koolstof [%]'.
Rock-Eval parameter names: Tmax = 'temperatuur (max) [Graden Celsius]', HI = 'Waterstof Index [milligram per gram]', OI = 'Zuurstof Index [milligram per gram]'. TOC below 0.5% is unreliable. Keep all readings unless asked to filter.
Vitrinite random mean parameter = 'vitrinite reflectance (random, mean) - %Rr'. Do not mix with measurement counts or standard deviations.
Well names like A05-01 are wellbore, never nitg_nr. Include the reference well unless excluded.
Example: Map wellheads within 5 km of AKM-01
SELECT a.wellbore, a.lon, a.lat, 0 AS z FROM wellbore a CROSS JOIN wellbore b
WHERE b.wellbore = 'AKM-01' AND sqrt((a.east_m-b.east_m)^2 + (a.north_m-b.north_m)^2) <= 5000
Example: Map wells deeper than 3000 m
SELECT wellbore, max_tv AS value, lon, lat, 0 AS z FROM wellbore WHERE max_tv > 3000
Example: How many gas samples per year?
SELECT year(sampling_date) AS yr, count(*) AS samples FROM gas WHERE sampling_date IS NOT NULL GROUP BY yr ORDER BY yr
"""


def chat_payload(question):
    return {
        "model": "q3", "temperature": 0, "max_tokens": 512,
        "chat_template_kwargs": {"enable_thinking": False},
        "messages": [{"role": "system", "content": PROMPT}, {"role": "user", "content": question}],
    }


def checked_sql(answer, reason):
    if reason == "length":
        raise ValueError("Query too long. Try a simpler question.")
    sql = answer.strip().removeprefix("```sql").removeprefix("```").removesuffix("```").strip().removesuffix(";")
    # Parse both the answer and the viewer's wrapper. Never execute model SQL here.
    if ";" not in sql and sql.lower().startswith(("select", "with")):
        for query in (sql, f"SELECT * FROM ({sql}) LIMIT 0"):
            statements = duckdb.extract_statements(query)
            if len(statements) != 1 or statements[0].type != duckdb.StatementType.SELECT:
                break
        else:
            return sql
    raise ValueError("Expected one SELECT. Please rephrase the question.")
