"""Build data/news.json: recent news about this wall's kind of place, from public RSS and Atom feeds.

    python3 tools/news.py <archives|galleries|museums|libraries|gardens> [out]

The same file is in all four walls; SOURCES below picks the feeds for each. Runs daily in .github/workflows/news.yml.
A feed that fails is skipped, and items already collected are kept for 60 days, so one bad feed never empties the list.
The Grand Wall of GLAM reads each wall's data/news.json and shows them together.
"""
import email.utils, json, re, sys, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone


def gnews(q):  # Google News search feed, India edition, last week
    return 'https://news.google.com/rss/search?' + urllib.parse.urlencode({'q': q + ' when:7d', 'hl': 'en-IN', 'gl': 'IN', 'ceid': 'IN:en'})


SOURCES = {  # (label, feed url); a label of None means "use the source the feed names for each item"
    'archives': [('Internet Archive Blogs', 'https://blog.archive.org/feed/'), ('Archives Hub', 'https://blog.archiveshub.jisc.ac.uk/feed/'),
                 ('AOTUS, US National Archives', 'https://aotus.blogs.archives.gov/feed/'),
                 (None, gnews('"national archives" OR "state archives" OR "film archive" OR "archives" digitisation')), (None, gnews('archives India manuscripts OR records digitised'))],
    'libraries': [('American Libraries', 'https://americanlibrariesmagazine.org/feed/'),
                  (None, gnews('"public library" OR "national library" OR "digital library"')), (None, gnews('library India readers OR books OR digital'))],
    'museums': [('Hyperallergic', 'https://hyperallergic.com/feed/'),
                (None, gnews('museum opens OR exhibition OR collection')), (None, gnews('museum India'))],
    'gardens': [(None, gnews('"botanical garden" OR zoo OR herbarium OR aquarium')), (None, gnews('"botanical garden" OR zoo OR "biological park" India'))],
    'galleries': [(None, gnews('"art gallery" OR biennale OR "art fair" exhibition')), (None, gnews('art gallery India exhibition'))],
}
KEEP_DAYS, MAX_ITEMS = 60, 60
UA = {'User-Agent': 'servantsofknowledge-walls-news/1.0 (open data project)'}


def local(tag):
    return tag.rsplit('}', 1)[-1]


def when(text):
    """RSS (RFC 822) or Atom (ISO 8601) date -> aware datetime, or None."""
    if not text:
        return None
    try:
        d = email.utils.parsedate_to_datetime(text.strip())
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(text.strip().replace('Z', '+00:00'))
        except ValueError:
            return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def parse(xml, label):
    """Items of an RSS or Atom feed as dicts {t, u, src, d}."""
    out = []
    for el in ET.fromstring(xml).iter():
        if local(el.tag) not in ('item', 'entry'):
            continue
        f = {local(c.tag): c for c in el}
        title = (f['title'].text or '').strip() if 'title' in f else ''
        link = f.get('link')
        url = (link.get('href') or link.text or '').strip() if link is not None else ''
        d = when(next((f[k].text for k in ('pubDate', 'published', 'updated', 'date') if k in f), None))
        src = label or ((f['source'].text or '').strip() if 'source' in f else '')
        if not label and src and title.endswith(' - ' + src):
            title = title[:-len(src) - 3]  # Google News puts " - Source" on every title
        if title and url.startswith('http') and d:
            out.append({'t': re.sub(r'\s+', ' ', title), 'u': url, 'src': src, 'd': d.astimezone(timezone.utc).isoformat(timespec='minutes')})
    return out


def main(wall, out):
    try:
        old = json.load(open(out))['items']
    except (OSError, ValueError, KeyError):
        old = []
    fresh = []
    for label, url in SOURCES[wall]:
        try:
            items = parse(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read(), label)
            print(len(items), 'from', label or url)
            fresh += items
        except Exception as error:  # a broken or blocked feed is skipped, not fatal
            print('skipped', label or url, error, file=sys.stderr)
    cut = (datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)).isoformat()
    seen, items = set(), []
    for it in sorted(fresh + old, key=lambda x: x['d'], reverse=True):
        key = it['u'] if 'news.google.' not in it['u'] else it['t'].lower()  # Google links differ per fetch: match on title
        if it['d'] >= cut and key not in seen and it['t'].lower() not in seen:
            seen |= {key, it['t'].lower()}
            items.append(it)
    json.dump({'updated': datetime.now(timezone.utc).isoformat(timespec='minutes'), 'items': items[:MAX_ITEMS]}, open(out, 'w'), ensure_ascii=False, indent=0)
    print(len(items[:MAX_ITEMS]), 'news items for', wall)


if __name__ == '__main__':
    rss = b'<rss><channel><item><title>Museum opens - The Hindu</title><link>https://news.google.com/x</link><pubDate>Wed, 10 Dec 2026 08:00:00 GMT</pubDate><source url="https://thehindu.com">The Hindu</source></item></channel></rss>'
    atom = b'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>New scans</title><link href="https://blog.example/a"/><updated>2026-12-09T10:00:00Z</updated></entry></feed>'
    assert parse(rss, None) == [{'t': 'Museum opens', 'u': 'https://news.google.com/x', 'src': 'The Hindu', 'd': '2026-12-10T08:00+00:00'}], parse(rss, None)
    assert parse(atom, 'Blog')[0]['u'] == 'https://blog.example/a' and parse(atom, 'Blog')[0]['src'] == 'Blog'
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'data/news.json')
