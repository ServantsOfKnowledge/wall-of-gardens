"""Keep small copies of the hand-picked places' Commons photos in assets/photos/, credited in data/photos.json.

    python3 tools/photo_copies.py data/<things>.json

Each place's "photo" (a Commons file name, from tools/photos.py) is fetched as a 500 px thumbnail (a width on
Wikimedia's standard list), saved as WebP, and listed with its author and licence so the page can credit it.
A file already copied is kept, so a weekly run only fetches new photos. Needs Pillow. Runs in GitHub Actions
(.github/workflows/photo-copies.yml); the sandbox this was written in cannot reach Commons.
"""
import hashlib, html, io, json, os, re, sys, time, urllib.parse, urllib.request
from PIL import Image

API = 'https://commons.wikimedia.org/w/api.php'
UA = {'User-Agent': 'wall-of-guides-photos/1.0 (https://github.com/ServantsOfKnowledge)'}
OUT, LIST, WIDTH = 'assets/photos', 'data/photos.json', 500


def get(url):
    for wait in (0, 5, 20):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read()
        except Exception as e:
            err = e
    raise err


def plain(s):
    """Commons' Artist field is HTML; keep the words."""
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s or ''))).strip()[:120]


def info(reply):
    """file name -> (thumb url, author, licence) from one imageinfo reply."""
    q = reply.get('query', {})
    back = {n['to']: n['from'] for n in q.get('normalized', [])}
    out = {}
    for p in q.get('pages', {}).values():
        ii = (p.get('imageinfo') or [None])[0]
        if not ii or not ii.get('thumburl'):
            continue
        m = ii.get('extmetadata', {})
        name = back.get(p['title'], p['title'])
        out[name.split(':', 1)[1]] = (ii['thumburl'], plain(m.get('Artist', {}).get('value')), plain(m.get('LicenseShortName', {}).get('value')))
    return out


def main(path):
    key = os.path.basename(path).rsplit('.', 1)[0]
    files = sorted({a['photo'] for a in json.load(open(path))[key] if a.get('photo')})
    try:
        before = json.load(open(LIST))
    except Exception:
        before = {}
    os.makedirs(OUT, exist_ok=True)
    out = {f: before[f] for f in files if f in before and os.path.exists(before[f]['src'])}
    todo = [f for f in files if f not in out]
    for i in range(0, len(todo), 50):
        q = {'action': 'query', 'format': 'json', 'prop': 'imageinfo', 'iiprop': 'url|extmetadata', 'iiurlwidth': WIDTH,
             'iiextmetadatafilter': 'Artist|LicenseShortName', 'titles': '|'.join('File:' + f for f in todo[i:i + 50])}
        try:
            found = info(json.loads(get(API + '?' + urllib.parse.urlencode(q))))
        except Exception as e:
            print('api:', str(e)[:80], file=sys.stderr); continue
        for f, (url, author, licence) in found.items():
            try:
                im = Image.open(io.BytesIO(get(url))); im.thumbnail((WIDTH, WIDTH * 2))
                src = f"{OUT}/{hashlib.md5(f.encode()).hexdigest()[:12]}.webp"
                im.convert('RGB').save(src, 'WEBP', quality=72, method=6)
                out[f] = {'src': src, 'author': author, 'licence': licence}
            except Exception as e:
                print(f, str(e)[:80], file=sys.stderr)
    keep = {os.path.basename(v['src']) for v in out.values()}
    for old in os.listdir(OUT):
        if old not in keep: os.remove(f'{OUT}/{old}')
    json.dump(dict(sorted(out.items())), open(LIST, 'w'), ensure_ascii=False, indent=0)
    print(f'{len(out)} of {len(files)} photos copied, {len(todo)} fetched this run')


def _check():
    r = {'query': {'normalized': [{'from': 'File:A_b.jpg', 'to': 'File:A b.jpg'}], 'pages': {'1': {'title': 'File:A b.jpg', 'imageinfo': [
        {'thumburl': 'https://u/x.jpg', 'extmetadata': {'Artist': {'value': '<a href="x">Jo &amp; Ann</a>'}, 'LicenseShortName': {'value': 'CC BY-SA 4.0'}}}]},
        '-1': {'title': 'File:Gone.jpg', 'missing': ''}}}}
    assert info(r) == {'A_b.jpg': ('https://u/x.jpg', 'Jo & Ann', 'CC BY-SA 4.0')}, info(r)


if __name__ == '__main__':
    _check()
    main(sys.argv[1])
