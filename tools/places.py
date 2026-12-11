"""Add the city and the state or province to every place in the guide's data files.

    python3 tools/places.py data/world-<things>.json data/<things>.json

State: each point is looked up in Natural Earth's admin-1 map (states, provinces, regions; public domain),
so state names are the same on the wall and on the world layer. Wall entries get a "state" key.
City: world rows get the place Wikidata says they are in (P131, "located in"), usually the city or town;
wall entries already have a city. World rows get "city" and "state" columns added to "fields".
Needs numpy. Runs in the weekly world-layer Action; Wikidata is not reachable from every machine, and
then the cities already in the file are kept.
"""
import json, os, re, sys, time, urllib.parse, urllib.request
import numpy as np

SRC = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson'
BY_REGION = {'France', 'Italy', 'Spain', 'Philippines'}
WHOLE = {'Hong Kong S.A.R.': 'Hong Kong', 'Macao S.A.R': 'Macau', 'Singapore': 'Singapore'}  # city-states: districts are not states
CACHE = os.path.join(os.environ.get('RUNNER_TEMP', '/tmp'), 'ne_admin1.geojson')


def regions():
    if not os.path.exists(CACHE):
        urllib.request.urlretrieve(SRC, CACHE)
    out = []
    for f in json.load(open(CACHE))['features']:
        g, p = f['geometry'], f['properties']
        if not g:
            continue
        polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        rings = [np.array(r, dtype=float) for poly in polys for r in poly]
        allp = np.vstack(rings)
        # In these countries Natural Earth's units are provinces or boroughs; the region (or UK nation) is the one people call the state.
        name = WHOLE[p['admin']] if p['admin'] in WHOLE else p['geonunit'] if p['admin'] == 'United Kingdom' else p['region'] if p['admin'] in BY_REGION and p.get('region') else p.get('name_en') or p.get('name') or ''
        out.append((name, allp[:, 0].min(), allp[:, 0].max(), allp[:, 1].min(), allp[:, 1].max(), rings))
    return out


def inside(rings, x, y):
    """Even-odd rule over all rings of a region (holes included), vectorised over points."""
    hit = np.zeros(len(x), bool)
    for r in rings:
        x1, y1, x2, y2 = r[:-1, 0][:, None], r[:-1, 1][:, None], r[1:, 0][:, None], r[1:, 1][:, None]
        cross = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / np.where(y2 == y1, 1e-12, y2 - y1) + x1)
        hit ^= (cross.sum(0) % 2).astype(bool)
    return hit


def states(lats, lons, regs):
    names = np.array([''] * len(lats), dtype=object)
    # Points on the coast can fall just into the sea at this scale: try them again nudged a few km inland.
    for dx, dy in [(0, 0)] + [(a * s, b * s) for s in (.03, .1) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1))]:
        todo = np.flatnonzero(names == '')
        if not len(todo):
            break
        x, y = lons[todo] + dx, lats[todo] + dy
        for name, x0, x1, y0, y1, rings in regs:
            m = np.flatnonzero((x >= x0) & (x <= x1) & (y >= y0) & (y <= y1) & (names[todo] == ''))
            for i in range(0, len(m), 4000):
                part = m[i:i + 4000]
                names[todo[part[inside(rings, x[part], y[part])]]] = name
    return names


def cities(qids):
    """Wikidata P131 label for each item, in batches; a batch that fails is skipped (its cities stay as they were)."""
    got = {}
    for i in range(0, len(qids), 1500):
        q = f'''SELECT ?a ?pLabel WHERE {{ VALUES ?a {{ {' '.join('wd:' + x for x in qids[i:i + 1500])} }} ?a wdt:P131 ?p .
          SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,mul,fr,es,de,it,pt,ru,ja,zh,hi". }} }}'''
        for attempt in range(3):
            try:
                req = urllib.request.Request('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': q}).encode(),
                                             {'User-Agent': 'wall-of-guides-places/1.0 (open data project)', 'Accept': 'application/sparql-results+json'})
                for b in json.loads(urllib.request.urlopen(req, timeout=20 if i == 0 else 120).read())['results']['bindings']:
                    name = b.get('pLabel', {}).get('value', '')
                    if not re.fullmatch(r'Q\d+', name):
                        got.setdefault(b['a']['value'].rsplit('/', 1)[1], name)
                break
            except Exception as error:
                print('cities: retry', error, file=sys.stderr)
                if not got and i == 0 and attempt == 2:
                    return got  # Wikidata unreachable from here: keep the cities already in the file
                time.sleep(10 * (attempt + 1))
        time.sleep(0.5)
    return got


def column(fields, rows, name):
    if name not in fields:
        fields.append(name)
        for r in rows:
            r.append('')
    return fields.index(name)


def annotate(path, regs):
    data = json.load(open(path))
    key = next(k for k, v in data.items() if isinstance(v, list) and k not in ('fields', 'days'))
    rows = data[key]
    if not rows:
        return
    world = isinstance(rows[0], list)
    if world:
        fields = data['fields']
        ci, col = column(fields, rows, 'city'), column(fields, rows, 'state')
        found = cities([r[fields.index('wikidata')] for r in rows])
        for r in rows:
            r[ci] = found.get(r[fields.index('wikidata')], r[ci])
        print(path, f'{len(found)} cities from Wikidata')
        pts = [(r[1], r[2]) for r in rows]
    else:
        pts = [(r['lat'], r['lon']) if r.get('lat') is not None else (np.nan, np.nan) for r in rows]
    lat, lon = np.array(pts, dtype=float).T
    found = states(lat, lon, regs)
    for r, s in zip(rows, found):
        if world:
            r[col] = s
        elif r.get('lat') is not None and not r.get('approx'):
            r['state'] = s  # entries placed at the middle of a country (approx) keep no state
    json.dump(data, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(path, f'{(found != "").sum()} of {len(rows)} placed in a state')


if __name__ == '__main__':
    regs = regions()
    lat, lon = np.array([12.97, 40.71, 51.5, 0.0]), np.array([77.59, -74.0, -0.12, -160.0])
    assert list(states(lat, lon, regs)) == ['Karnataka', 'New York', 'England', ''], states(lat, lon, regs)
    for p in sys.argv[1:]:
        annotate(p, regs)
