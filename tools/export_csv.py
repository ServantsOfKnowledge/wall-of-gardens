"""Write data/<key>.csv: every place on the wall and on the map layers, one row each, for researchers.

Usage: python3 tools/export_csv.py <key>   (key = the wall's data file stem, e.g. theatres)
"""
import csv, glob, json, os, sys

key = sys.argv[1]
BASE = ['layer', 'name', 'lat', 'lon', 'approx', 'country', 'state', 'city', 'kind', 'wikidata', 'url', 'founded', 'image']
rows, extra = [], []

wall = json.load(open(f'data/{key}.json'))
for a in wall[key]:
    rows.append({**a, 'layer': 'wall', 'image': a.get('photo', ''), 'approx': 'yes' if a.get('approx') else '',
                 'source': 'Wall (CC BY 4.0)'})

for f in sorted(glob.glob('data/*.json')):
    j = json.load(open(f))
    if not isinstance(j, dict) or 'fields' not in j:
        continue  # the wall itself, news, logos, photos
    fields = j['fields']
    extra += [c for c in fields if c not in BASE and c not in extra]
    stem = os.path.basename(f)[:-5]
    layer = stem.split('-')[0] if stem != key else stem  # world-x -> world, osm-x -> osm, iima -> iima
    places = j.get(key) or next(v for k, v in j.items() if isinstance(v, list) and k != 'fields')
    for p in places:
        rows.append({**dict(zip(fields, p)), 'layer': layer, 'source': j.get('source', '')})

cols = BASE + extra + ['source']
with open(f'data/{key}.csv', 'w', newline='', encoding='utf-8') as out:
    w = csv.DictWriter(out, cols, extrasaction='ignore')
    w.writeheader()
    w.writerows({c: ('' if r.get(c) is None else r.get(c, '')) for c in cols} for r in rows)
assert sum(1 for _ in open(f'data/{key}.csv', encoding='utf-8')) >= len(rows) + 1
print(f'data/{key}.csv: {len(rows)} rows')
