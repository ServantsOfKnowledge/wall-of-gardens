"""Add a photo of the building or site to every place in the guide's data files that has one on Wikimedia Commons.

    python3 tools/photos.py data/world-<things>.json data/<things>.json

World rows: the Commons file Wikidata gives as the item's image (P18), in a new "image" column.
Wall entries: each one's Wikidata item (its stored "wikidata" id, else a name search taking the first hit within
25 km, or with exactly the same name when the entry has no exact spot) gives "photo" (P18, else interior P5775),
"logo" (P154, used by tools/logos.py when the website has no good icon) and "url" (P856) where the entry has none.
Only file names are stored; pages load the pictures from Commons, which hosts them under their own free licences.
Runs in the weekly world-layer Action; when Wikidata can't be reached, the photos already in the files are kept.
"""
import json, math, re, sys, time, urllib.parse, urllib.request

UA = {'User-Agent': 'wall-of-guides-photos/1.1 (open data project)'}


def call(url, data=None, tries=5):
    for attempt in range(tries):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(url, data, {**UA, 'Accept': 'application/json, application/sparql-results+json'}), timeout=120).read())
        except Exception as error:
            print('photos: retry', error, file=sys.stderr)
            wait = getattr(error, 'headers', None) and error.headers.get('Retry-After')  # 429s say how long to wait
            time.sleep(int(wait) if wait and wait.isdigit() else 20 * (attempt + 1))
    return None


def images(qids):
    """P18 file name per item, in batches; a batch that fails is skipped."""
    got = {}
    for i in range(0, len(qids), 1500):
        q = f"SELECT ?a ?img WHERE {{ VALUES ?a {{ {' '.join('wd:' + x for x in qids[i:i + 1500])} }} ?a wdt:P18 ?img . }}"
        res = call('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': q}).encode())
        if res is None and i == 0:
            return None  # Wikidata unreachable from here
        if res is None:
            print('photos: skipped a batch', file=sys.stderr)
        for b in (res or {}).get('results', {}).get('bindings', []):
            got.setdefault(b['a']['value'].rsplit('/', 1)[1], file_name(b['img']['value']))
        time.sleep(2)
    return got


def file_name(url):
    return urllib.parse.unquote(url.rsplit('/', 1)[1]).replace('_', ' ')


def km(la1, lo1, la2, lo2):
    r = math.pi / 180
    h = math.sin((la2 - la1) * r / 2) ** 2 + math.cos(la1 * r) * math.cos(la2 * r) * math.sin((lo2 - lo1) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def claim(e, prop):
    vals = [c['mainsnak'].get('datavalue', {}).get('value') for c in e.get('claims', {}).get(prop, []) if c.get('rank') != 'deprecated']
    return next((v for v in vals if v), None)


def match(entry, entities):
    """The search hit that is this place: within 25 km, or the same name when the entry has no exact spot; one with a photo first."""
    def near(e):
        pos = [c['mainsnak'].get('datavalue', {}).get('value') for c in e.get('claims', {}).get('P625', [])]
        if entry.get('lat') is not None and not entry.get('approx') and any(p and km(entry['lat'], entry['lon'], p['latitude'], p['longitude']) < 25 for p in pos):
            return True
        label = (e.get('labels', {}).get('en') or {}).get('value', '')
        return (entry.get('approx') or entry.get('lat') is None or not pos) and label.casefold() == entry['name'].casefold()
    hits = [e for e in entities if e.get('id') and near(e)]
    return next((e for e in hits if claim(e, 'P18')), hits[0] if hits else None)


def apply(entry, e):
    entry['wikidata'] = e['id']
    for key, prop in (('photo', 'P18'), ('photo', 'P5775'), ('logo', 'P154')):
        v = claim(e, prop)
        if v and not (key == 'photo' and entry.get('photo') and prop != 'P18'):
            entry[key] = v
    site = claim(e, 'P856')
    if site and not entry.get('url') and re.match(r'https?://', site):
        entry['url'] = site


def wall_photos(rows):
    api = 'https://www.wikidata.org/w/api.php?'
    get = lambda ids: (call(api + urllib.parse.urlencode({'action': 'wbgetentities', 'ids': '|'.join(ids), 'props': 'claims|labels', 'languages': 'en', 'format': 'json'})) or {}).get('entities', {})
    known = [a for a in rows if a.get('wikidata')]
    ents = {}
    for i in range(0, len(known), 50):
        ents.update(get([a['wikidata'] for a in known[i:i + 50]]))
    if known and not ents:
        return None  # Wikidata unreachable from here
    for a in known:
        if a['wikidata'] in ents:
            apply(a, ents[a['wikidata']])
    for a in rows:
        if a.get('wikidata'):
            continue
        hits = call(api + urllib.parse.urlencode({'action': 'wbsearchentities', 'search': a['name'], 'language': 'en', 'limit': 7, 'format': 'json'}))
        ids = [h['id'] for h in (hits or {}).get('search', [])]
        if ids:
            got = get(ids)
            m = match(a, [got.get(i, {}) for i in ids])
            if m:
                apply(a, m)
        time.sleep(1)
    return sum(1 for a in rows if a.get('photo'))


def annotate(path):
    data = json.load(open(path))
    key = next(k for k, v in data.items() if isinstance(v, list) and k not in ('fields', 'days'))
    rows = data[key]
    if not rows:
        return
    if isinstance(rows[0], list):
        fields = data['fields']
        if 'image' not in fields:
            fields.append('image')
            for r in rows:
                r.append('')
        ii, wi = fields.index('image'), fields.index('wikidata')
        got = images([r[wi] for r in rows])
        if got is None:
            return print(path, 'Wikidata unreachable: photos kept')
        for r in rows:
            r[ii] = got.get(r[wi], '')
        print(path, f'{len(got)} of {len(rows)} with a photo')
    else:
        found = wall_photos(rows)
        if found is None:
            return print(path, 'Wikidata unreachable: photos kept')
        print(path, f"{found} of {len(rows)} wall entries with a photo, {sum(1 for a in rows if a.get('url'))} with a website, {sum(1 for a in rows if a.get('logo'))} with a Wikidata logo")
    json.dump(data, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    assert file_name('http://commons.wikimedia.org/wiki/Special:FilePath/National%20Archives_of%20India.jpg') == 'National Archives of India.jpg'
    near = {'claims': {'P18': [{'mainsnak': {'datavalue': {'value': 'a.jpg'}}}], 'P625': [{'mainsnak': {'datavalue': {'value': {'latitude': 28.62, 'longitude': 77.22}}}}]}, 'id': 'Q1'}
    far = {**near, 'id': 'Q2', 'claims': {**near['claims'], 'P625': [{'mainsnak': {'datavalue': {'value': {'latitude': 51.5, 'longitude': 0}}}}]}}
    assert match({'name': 'x', 'lat': 28.6143, 'lon': 77.2167}, [far, near])['id'] == 'Q1'
    web = {'id': 'Q3', 'labels': {'en': {'value': 'Open Library'}}, 'claims': {'P856': [{'mainsnak': {'datavalue': {'value': 'https://openlibrary.org/'}}}]}}
    assert match({'name': 'open library', 'lat': 0, 'lon': 0, 'approx': 'country'}, [far, web])['id'] == 'Q3'
    e = {'name': 'x'}; apply(e, {**near, 'claims': {**near['claims'], **web['claims']}})
    assert e == {'name': 'x', 'wikidata': 'Q1', 'photo': 'a.jpg', 'url': 'https://openlibrary.org/'}
    for p in sys.argv[1:]:
        annotate(p)
