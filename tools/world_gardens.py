"""Build data/world-gardens.json: every botanical garden, zoo, herbarium, aquarium and arboretum on Wikidata with a location.

    python3 tools/world_gardens.py [out]

Roots are looked up by their English label at run time (the class with the most items wins), so a wrong
hard-coded Q-id can't silently empty the map. Every subclass of a root is included. Wikidata is CC0.
Runs weekly in GitHub Actions (.github/workflows/world-gardens.yml); the sandbox this was written in
could not reach Wikidata, so the first run there is the first real test.
"""
import json, re, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import date

# Closed, or no longer a place you can visit, though Wikidata does not say so yet. Same list in all the walls.
CLOSED = {'Q7433553',    # Science Gallery Dublin, closed 2022
          'Q124618436'}  # Science Gallery Atlanta, now pop-ups only, no gallery

UA = {'User-Agent': 'wall-of-gardens-data/1.0 (open data project)', 'Accept': 'application/sparql-results+json'}
# English label of each root class -> the kind its subclasses default to. Order matters: a class under two roots takes the first.
ROOTS = [('herbarium', 'herbarium'), ('seed bank', 'herbarium'), ('public aquarium', 'aquarium'), ('arboretum', 'arboretum'),
         ('zoo', 'zoo'), ('botanical garden', 'botanic')]
# A subclass's own label beats its root's default. Order matters: "safari park" before "park", "aquarium" before "zoo".
KINDS = [('herbarium', r'herbari|seed bank|seed vault|gene bank|fungari'),
         ('aquarium', r'aquari|oceanari|dolphinari|sea life|marine park'),
         ('arboretum', r'arboret|pinetum|fruticetum|tree collection'),
         ('wildlife', r'safari|wildlife|sanctuary|rescue|rehabilit|breeding cent|game park|animal park|wildpark|nature park'),
         ('zoo', r'\bzoo|zoolog|menager|aviar|bird park|insectar|butterfl|reptil|vivari|terrari|petting'),
         ('botanic', r'botan|physic garden|herb garden|alpine garden|rosari|rose garden|cact|orchid|fern|palm house|conservator|glasshouse|greenhouse')]
PAGE = 20000


def sparql(query, tries=6):
    for attempt in range(tries):
        try:
            body = urllib.request.urlopen(urllib.request.Request('https://query.wikidata.org/sparql', urllib.parse.urlencode({'query': query}).encode(), UA), timeout=120).read()
            return json.loads(body)['results']['bindings']
        except urllib.error.HTTPError as error:
            if error.code in (400, 500):  # 500 is usually a query timeout: the caller splits the batch
                raise
            print('retry', error, file=sys.stderr)
        except Exception as error:  # 429s, resets and client timeouts: back off
            print('retry', error, file=sys.stderr)
        time.sleep(10 * (attempt + 1))
    raise SystemExit('Wikidata did not answer')


def qid(uri):
    return uri.rsplit('/', 1)[1]


def kind_of(label, default):
    for kind, pattern in KINDS:
        if re.search(pattern, label or '', re.I):
            return kind
    return default


def roots():
    """Label -> Q-id of the class with that English label that has the most direct instances."""
    labels = ' '.join(f'"{label}"@en' for label, _ in ROOTS)
    found = {}
    for b in sparql(f'SELECT ?c ?l (COUNT(?a) AS ?n) WHERE {{ VALUES ?l {{ {labels} }} ?c rdfs:label ?l . ?a wdt:P31 ?c }} GROUP BY ?c ?l'):
        label, n = b['l']['value'], int(b['n']['value'])
        if n > found.get(label, ('', -1))[1]:
            found[label] = (qid(b['c']['value']), n)
    print('roots', found, file=sys.stderr)
    assert {'botanical garden', 'zoo', 'herbarium'} <= set(found), found
    return {label: q for label, (q, _) in found.items()}


LABELS = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,fr,es,de,it,pt,ru,ja,zh,hi". }'


def add(rows, classes, seen):
    for b in rows:
        point = re.match(r'Point\(([-\d.eE]+) ([-\d.eE]+)\)', b['coord']['value'])
        key = qid(b['a']['value'])
        name = b.get('aLabel', {}).get('value', key)
        if not point or key in seen or key in CLOSED or re.fullmatch(r'Q\d+', name):
            continue
        # 3 decimals is about 100 m, plenty for a world map, and keeps the file small.
        seen[key] = [name, round(float(point[2]), 3), round(float(point[1]), 3), b.get('countryLabel', {}).get('value', ''), key, classes[qid(b['c']['value'])]]


def fetch(batch, classes, seen, borrow=False):
    """One query for a batch of classes; on a server timeout, split the batch in two and try each half.
    borrow: places with no point of their own (often a university's herbarium) take the point of what they are in or part of."""
    where = ('?a wdt:P31 ?c . FILTER NOT EXISTS { ?a wdt:P625 [] } ?a wdt:P276|wdt:P361|wdt:P749 ?p . ?p wdt:P625 ?coord .' if borrow
             else '?a wdt:P31 ?c ; wdt:P625 ?coord .')
    try:
        rows = sparql(f'''SELECT ?a ?aLabel ?c ?coord ?countryLabel WHERE {{ VALUES ?c {{ {' '.join('wd:' + c for c in batch)} }}
          {where} FILTER NOT EXISTS {{ ?a wdt:P576|wdt:P3999 [] }} OPTIONAL {{ ?a wdt:P17 ?country }} {LABELS} }} LIMIT {PAGE}''')
    except urllib.error.HTTPError:
        if len(batch) == 1:
            print('gave up on', batch[0], file=sys.stderr); return
        half = len(batch) // 2
        fetch(batch[:half], classes, seen, borrow); fetch(batch[half:], classes, seen, borrow); return
    add(rows, classes, seen)
    time.sleep(0.5)


def main(out):
    classes, top = {}, roots()
    for label, default in ROOTS:
        if label not in top:
            continue
        for b in sparql(f'SELECT ?c ?cLabel WHERE {{ ?c wdt:P279* wd:{top[label]} . SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }} }}'):
            c = qid(b['c']['value'])
            if c not in classes:
                classes[c] = default if c == top[label] else kind_of(b.get('cLabel', {}).get('value', ''), default)
    seen = {}
    # Specific classes first, so a place that is both "alpine garden" and "botanical garden" gets the more useful kind;
    # the root classes hold the most items, so each gets a query of its own at the end.
    rest = [c for c in classes if c not in top.values()]
    for i in range(0, len(rest), 40):
        fetch(rest[i:i + 40], classes, seen)
    for q in top.values():
        fetch([q], classes, seen)
    herb = [c for c, k in classes.items() if k == 'herbarium']
    for i in range(0, len(herb), 40):
        fetch(herb[i:i + 40], classes, seen, borrow=True)
    assert len(seen) > 2000, f'only {len(seen)} places: refusing to overwrite'
    json.dump({'source': 'Wikidata (CC0)', 'retrieved': date.today().isoformat(), 'count': len(seen), 'fields': ['name', 'lat', 'lon', 'country', 'wikidata', 'kind'],
               'gardens': sorted(seen.values())}, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(seen), 'places from', len(classes), 'classes')


if __name__ == '__main__':
    assert [kind_of(x, 'botanic') for x in ('safari park', 'public aquarium', 'alpine garden', 'seed bank', 'arboretum', 'petting zoo', 'garden')] == \
        ['wildlife', 'aquarium', 'botanic', 'herbarium', 'arboretum', 'zoo', 'botanic']
    main(sys.argv[1] if len(sys.argv) > 1 else 'data/world-gardens.json')
