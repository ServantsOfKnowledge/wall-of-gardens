"""Fetch each wall place's logo into assets/logos/ and list them in data/logos.json.

    python3 tools/logos.py data/<things>.json

Tried in order, keeping the first that is an SVG or at least 64 px (else the largest usable one): the icons the
place's home page declares (apple-touch-icon, SVG, then the largest stated size), its Wikidata logo (P154, the
"logo" field tools/photos.py adds), DuckDuckGo's copy of the site icon, then /favicon.ico. Needs Pillow.
Logos stay their owners' marks; they are shown only to identify each place. Runs in GitHub Actions
(.github/workflows/logos.yml and the weekly world job), because the sandbox this was written in cannot reach the sites.
"""
import html.parser, io, json, os, re, sys, urllib.parse, urllib.request
from PIL import Image

UA = {'User-Agent': 'Mozilla/5.0 (compatible; wall-of-guides-logos/1.1)'}
TYPES = {'image/png': 'png', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/svg+xml': 'svg', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif'}
MAX = 300_000
# Their `url` is a page about them on another site, so that site's icon would be the wrong logo.
NOT_THEIR_SITE = {'arango', 'pgsl', 'openspeaks', 'oki'}
# Icons that are not the place's mark: WordPress's default, and site icons that are placeholders or blank tiles.
NOT_A_LOGO = re.compile(r'/wp-includes/images/|apartheidmuseum\.org/favicons/|cinematheque\.fr/apple-touch-icon')


class Icons(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(); self.found = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        rel = (a.get('rel') or '').lower()
        if tag == 'link' and a.get('href') and ('icon' in rel.split() or 'apple-touch-icon' in rel or 'shortcut' in rel):
            size = max([int(n) for n in re.findall(r'(\d+)x\d+', a.get('sizes') or '')] or [0])
            # apple-touch-icon is usually a clean square logo; svg scales; then the largest stated size
            rank = (2 if 'apple-touch-icon' in rel else 1 if (a.get('type') == 'image/svg+xml' or a['href'].endswith('.svg')) else 0, size)
            self.found.append((rank, a['href']))


def get(url, limit=MAX * 4):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.geturl(), r.headers.get_content_type(), r.read(limit + 1)


def candidates(page_url, page):
    p = Icons(); p.feed(page.decode('utf-8', 'replace'))
    return [urllib.parse.urljoin(page_url, h) for _, h in sorted(p.found, reverse=True)] + [urllib.parse.urljoin(page_url, '/favicon.ico')]


def kind_of(ctype, body, url):
    if ctype in TYPES:
        return TYPES[ctype]
    if body[:8] == b'\x89PNG\r\n\x1a\n': return 'png'
    if body[:4] == b'\x00\x00\x01\x00': return 'ico'
    if body.lstrip()[:5] in (b'<svg ', b'<?xml') and b'<svg' in body[:2000]: return 'svg'
    ext = os.path.splitext(urllib.parse.urlparse(url).path)[1].lstrip('.').lower()
    return ext if ext in TYPES.values() else None


def pixels(ext, body):
    """Width of a usable image (svg counts as big), or 0 when it is broken or blank."""
    if ext == 'svg':
        return 0 if re.search(rb'<script|on\w+=', body, re.I) else 999
    try:
        im = Image.open(io.BytesIO(body))
        if ext == 'ico' and im.info.get('sizes'):
            im.size = max(im.info['sizes'])
        im = im.convert('RGBA')
        return im.width if im.getextrema()[3][1] > 0 else 0
    except Exception:
        return 0


def sources(a):
    """Candidate logo URLs for one place, best first."""
    found = []
    if a.get('url') and a['id'] not in NOT_THEIR_SITE:
        try:
            final, _, page = get(a['url'])
            found += candidates(final, page)[:-1]
        except Exception as e:
            print(a['id'], 'page:', str(e)[:60], file=sys.stderr)
    if a.get('logo'):
        found.append('https://commons.wikimedia.org/wiki/Special:FilePath/' + urllib.parse.quote(a['logo']) + '?width=256')
    if a.get('url') and a['id'] not in NOT_THEIR_SITE:
        host = urllib.parse.urlparse(a['url']).hostname
        found += [f'https://icons.duckduckgo.com/ip3/{host}.ico', urllib.parse.urljoin(a['url'], '/favicon.ico')]
    return found


def main(path):
    key = os.path.basename(path).rsplit('.', 1)[0]
    places = json.load(open(path))[key]
    os.makedirs('assets/logos', exist_ok=True)
    try:
        before = json.load(open('data/logos.json'))
    except Exception:
        before = {}
    out, failed = {}, []
    for a in places:
        best = None
        for icon in sources(a):
            try:
                url, ctype, body = get(icon, MAX)
            except Exception:
                continue
            ext = kind_of(ctype, body, url)
            if NOT_A_LOGO.search(url) or not ext or len(body) > MAX or len(body) < 100:
                continue
            px = pixels(ext, body)
            if px and (not best or px > best[0]):
                best = (px, ext, body, url)
            if px >= 64:
                break
        if not best:
            failed.append(a['id'])
            if a['id'] in before and os.path.exists(before[a['id']]['src']) and not NOT_A_LOGO.search(before[a['id']]['from']):
                out[a['id']] = before[a['id']]  # a site that is down this week keeps last week's logo
            continue
        _, ext, body, url = best
        for old in os.listdir('assets/logos'):
            if old.startswith(a['id'] + '.'): os.remove('assets/logos/' + old)
        path_ = f"assets/logos/{a['id']}.{ext}"
        open(path_, 'wb').write(body)
        out[a['id']] = {'src': path_, 'from': url}
    for old in os.listdir('assets/logos'):  # logos of places no longer listed, or now without one
        if old.rsplit('.', 1)[0] not in out: os.remove('assets/logos/' + old)
    json.dump(out, open('data/logos.json', 'w'), indent=0, sort_keys=True)
    print(len(out), 'logos;', len(failed), 'without:', ', '.join(failed))


if __name__ == '__main__':
    png = io.BytesIO(); Image.new('RGBA', (80, 80), (0, 0, 0, 255)).save(png, 'PNG')
    assert NOT_A_LOGO.search('https://x.org/wp-includes/images/w-logo-blue-white-bg.png') and not NOT_A_LOGO.search('https://x.org/logo.png')
    assert pixels('png', png.getvalue()) == 80 and pixels('png', b'junk') == 0 and pixels('svg', b'<svg onload=x>') == 0
    if len(sys.argv) > 1:
        main(sys.argv[1])
