{
const KINDS = { botanic: 'Botanical gardens', arboretum: 'Arboreta', herbarium: 'Herbaria and seed banks', zoo: 'Zoos', aquarium: 'Aquariums', wildlife: 'Wildlife parks and sanctuaries', garden: 'Display gardens' };
// Rows from IIMA Archives' "Archives on India" list (data/iima.json, built by tools/iima.py) join the world layer; their id is iima<n>, not a Wikidata Q-id.
const IIMA = 'https://archives.iima.ac.in/archives_on_india.html', isQ = w => /^Q\d+$/.test(w[4]);
const from = w => isQ(w) ? 'from Wikidata' : 'from IIMA Archives on India';
const srcA = w => isQ(w) ? `<a href="https://www.wikidata.org/wiki/${esc(w[4])}" target="_blank" rel="noopener">Wikidata ›</a>` : `${/^https?:\/\//.test(w[9] || '') ? `<a href="${esc(w[9])}" target="_blank" rel="noopener">Official site ›</a> ` : ''}<a href="${IIMA}" target="_blank" rel="noopener">IIMA list ›</a>`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NE_NAME = { 'United States': 'United States of America', 'Vatican City': 'Vatican' };
const ANY = [['volunteer', 'Take part from home or in person'], ['online', 'Explore online'], ['open', 'Visit: free days, tickets and open hours'], ['', 'Exhibitions, talks and workshops through the year']];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const col = k => `var(--${KINDS[k] ? k : 'garden'})`;
const px = lon => (lon + 180) / 360 * GEO.W, py = lat => (GEO.N - Math.max(GEO.S, Math.min(GEO.N, lat))) / (GEO.N - GEO.S) * GEO.H;
const state = { kind: '', q: '', view: 'wall', country: '', st: '', city: '', near: null };
let wMax = 120, WV = [], WC = -1, WS = -1, WI = -1, WK = -1, refit = false;
let A = [], DAYS = [], WORLD = [], byId = {}, LOGOS = {}, PHOTOS = {}, DECK = [];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const shuffle = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l; };
// The passport lives only in this browser; private browsing or blocked storage just means it is not kept.
let PASS; try { PASS = new Set(JSON.parse(localStorage.getItem('wog-passport') || '[]')); } catch { PASS = new Set(); }
const savePass = () => { try { localStorage.setItem('wog-passport', JSON.stringify([...PASS])); } catch {} $('pcount').textContent = [...PASS].filter(id => byId[id]).length; };

// Place filters: wall entries carry city and state; world rows carry them in the columns named in world.fields.
const ALIAS = { "People's Republic of China": 'China', 'Czech Republic': 'Czechia' };
const ctry = c => ALIAS[c] || c || '';
const cityOf = a => (a.city || '').replace(/ \(.*\)$/, '');
const placeOn = () => !!(state.country || state.near);
const placeOk = (country, st, city, lat, lon) => (!state.country || ctry(country) === state.country) && (!state.st || st === state.st) && (!state.city || city === state.city) && (!state.near || (lat != null && km(state.near.lat, state.near.lon, lat, lon) <= state.near.r));
const dist = (lat, lon) => state.near && lat != null ? km(state.near.lat, state.near.lon, lat, lon) : null;
const kmTag = (lat, lon) => { const d = dist(lat, lon); return d == null ? '' : ` · ${d < 10 ? d.toFixed(1) : Math.round(d)} km`; };
// Every count (chips, home stats, map headline, lists) comes from these two filters, so they always agree.
// World rows already on the wall are dropped at load, so nothing is counted twice.
const matches = (a, kind = state.kind) => placeOk(a.country, a.state, cityOf(a), a.approx ? null : a.lat, a.lon) && (!kind || a.kind === kind || a.own === kind) && (!state.q || [a.name, a.city, a.country, a.about, ...a.events.map(e => e.t)].join(' ').toLowerCase().includes(state.q));
const wMatches = (w, kind = state.kind) => (!kind || w[WK] === kind) && placeOk(w[3], w[WS], w[WC], w[1], w[2]) && (!state.q || w[0].toLowerCase().includes(state.q));
const shown = () => A.filter(a => matches(a));
const nextMonth = a => { const now = new Date().getMonth() + 1, ms = a.events.map(e => e.m).filter(Boolean); return ms.length ? ms.sort((x, y) => ((x - now + 12) % 12) - ((y - now + 12) % 12))[0] : null; };
const place = a => a.city === a.country ? esc(a.country) : `${esc(a.city)}, ${esc(a.country)}`;
// ---- Wikimedia Commons pictures. Straight to the thumbnail (no Special:FilePath redirect), at a width on Wikimedia's
// standard list (others get rate-limited); if that fails, the img falls back once to Special:FilePath (data-fb).
// A world row that is a hand-picked place under another name id: same name (letters only) within 30 km.
const nm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const sameAs = places => { const at = {}; for (const a of places) if (a.lat != null) (at[nm(a.name)] ||= []).push(a);
  return (name, lat, lon) => (at[nm(name)] || []).some(a => Math.abs(a.lat - lat) < .3 && Math.abs(a.lon - lon) < .4); };
const md5 = s => {
  const k = [], r = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], b = new TextEncoder().encode(s), n = ((b.length + 8 >> 6) + 1) * 16, w = new Uint32Array(n);
  for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
  b.forEach((x, i) => w[i >> 2] |= x << (i % 4 * 8)); w[b.length >> 2] |= 0x80 << (b.length % 4 * 8); w[n - 2] = b.length * 8;
  let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let o = 0; o < n; o += 16) {
    let [a, c, d, e] = h;
    for (let i = 0; i < 64; i++) {
      const q = i >> 4, f = q === 0 ? (c & d) | (~c & e) : q === 1 ? (e & c) | (~e & d) : q === 2 ? c ^ d ^ e : d ^ (c | ~e), g = [i, 5 * i + 1, 3 * i + 5, 7 * i][q] % 16;
      const t = (a + f + k[i] + w[o + g]) | 0, s2 = r[q * 4 + i % 4];
      a = e; e = d; d = c; c = (c + ((t << s2) | (t >>> (32 - s2)))) | 0;
    }
    h = [h[0] + a | 0, h[1] + c | 0, h[2] + d | 0, h[3] + e | 0];
  }
  return h.map(v => [0, 8, 16, 24].map(sh => ((v >>> sh) & 255).toString(16).padStart(2, '0')).join('')).join('');
};
const commonsPage = f => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(f.replace(/ /g, '_'))}`;
function thumb(f, w) {  // w: 120, 250, 330, 500 or 960
  const n = f.replace(/ /g, '_'), h = md5(n), e = encodeURIComponent(n), x = n.split('.').pop().toLowerCase();
  const name = x === 'svg' ? `${w}px-${e}.png` : /^tiff?$/.test(x) ? `lossy-page1-${w}px-${e}.jpg` : /^(pdf|djvu)$/.test(x) ? `page1-${w}px-${e}.jpg` : `${w}px-${e}`;
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${e}/${name}`;
}
const imgSrc = (f, w) => `src="${thumb(f, w)}" data-fb="https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=${w}"`;
addEventListener('error', e => { const i = e.target; if (i.dataset?.fb) { i.src = i.dataset.fb; delete i.dataset.fb; e.stopImmediatePropagation(); } }, true);
// A photo of the place from Wikimedia Commons (file name from Wikidata, via tools/photos.py); hidden if it fails to load.
// Hand-picked places use the copy tools/photo_copies.py keeps in assets/photos/, credited to its author and licence.
const photo = (f, hero) => { if (!f) return ''; const p = PHOTOS[f];
  return `<figure class="photo${hero ? ' hero' : ''}"><img ${p ? `src="${esc(p.src)}"` : imgSrc(f, 500)} alt="" loading="lazy" onerror="this.parentNode?.remove()"><figcaption><a href="${commonsPage(f)}" target="_blank" rel="noopener">Photo: ${p ? esc([p.author, p.licence].filter(Boolean).join(', ') || 'Wikimedia Commons') : 'Wikimedia Commons'}</a></figcaption></figure>`; };
const logo = (a, cls) => { const src = LOGOS[a.id]?.src || (a.logo && `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(a.logo)}?width=250`);
  return src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" onerror="this.remove()">` : ''; };
const ownTag = a => a.own === 'private' ? ' · private' : ' · government';
const kindTag = k => `<span class="kindtag"><i class="dot" style="background:${col(k)}"></i>${esc(KINDS[k] || 'Garden')}</span>`;

function chips() {
  const counts = {}, wall = A.filter(a => matches(a, '')), world = WORLD.filter(w => wMatches(w, ''));
  for (const k of [...wall.map(a => a.kind), ...world.map(w => w[WK])]) counts[k] = (counts[k] || 0) + 1;
  $('kinds').innerHTML = `<button type="button" class="fchip" data-k="" aria-pressed="${!state.kind}">All <small>${(wall.length + world.length).toLocaleString()}</small></button>` +
    ['government', 'private'].map(o => `<button type="button" class="fchip own" data-k="${o}" aria-pressed="${state.kind === o}">${o === 'government' ? 'Government' : 'Private'} <small>${wall.filter(a => a.own === o).length}</small></button>`).join('') +
    Object.keys(KINDS).filter(k => counts[k]).map(k => `<button type="button" class="fchip" data-k="${k}" aria-pressed="${state.kind === k}"><i style="background:${col(k)}"></i>${esc(KINDS[k])} <small>${counts[k].toLocaleString()}</small></button>`).join('');
}

function wall() {
  const list = shown(), regions = [...new Set(A.map(a => a.region))];
  const events = list.reduce((n, a) => n + a.events.length, 0);
  $('kpis').innerHTML = `<a class="kpi" href="#map"><b>${WORLD.length ? (WV.length + list.length).toLocaleString() : '—'}</b><span>${WORLD.length ? 'gardens on the world map ›' : 'world map layer: refreshed weekly'}</span></a>` + [[list.length, 'gardens on the wall'], [new Set(list.map(a => a.country)).size, 'countries'], [events, 'events and ways to visit']]
    .map(([b, s]) => `<div class="kpi"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');
  const box = a => { const m = nextMonth(a);
    return `<button type="button" class="box" data-id="${esc(a.id)}"><span class="lbl">${logo(a, 'lg')}<span class="nm">${esc(a.name)}</span><span class="pl">${place(a)}${kmTag(a.approx ? null : a.lat, a.lon)}${a.founded ? ' · since ' + esc(a.founded) : ''}</span></span><span class="ft">${kindTag(a.kind)}<span class="nx">${m ? esc(MONTHS[m - 1].slice(0, 3)) : esc(a.events.length + ' way' + (a.events.length > 1 ? 's' : '') + ' in')}</span></span><span class="back" aria-hidden="true">${a.founded ? `<b>since ${esc(a.founded)}</b>` : ''}<span>${esc(a.treasure || a.about)}</span></span></button>`; };
  const home = !state.kind && !state.q && !placeOn(); // home view (no filter, no search) leads with today and the treasures
  $('boxes').innerHTML = (home ? today() + deck() : '') + (list.length ? state.near ? `<h2 class="region">Nearest first <small>${list.length}</small></h2><div class="shelf">${[...list].sort((x, y) => dist(x.lat, x.lon) - dist(y.lat, y.lon)).map(box).join('')}</div>` : regions.map(r => {
    const rs = list.filter(a => a.region === r).sort((x, y) => x.country.localeCompare(y.country) || x.name.localeCompare(y.name));
    return rs.length ? `<h2 class="region">${esc(r)} <small>${rs.length}</small></h2><div class="shelf">${rs.map(box).join('')}</div>` : '';
  }).join('') : (placeOn() ? '<p class="empty">No garden on the wall here yet.</p>' : (KINDS[state.kind] && WV.length ? '<p class="empty">None on the wall yet. The ones on Wikidata are listed below.</p>' : '<p class="empty">No garden matches. Clear the search or pick All.' + (state.q ? ` Missing it? <a href="https://github.com/servantsofknowledge/wall-of-gardens/issues/new?template=missing-place.yml&name=${encodeURIComponent(state.q)}&title=${encodeURIComponent('Add: ' + state.q)}" target="_blank" rel="noopener">Add a missing place</a>.` : '') + '</p>'))) + wlist();
  wiki();
}

function today() {
  const now = new Date(), m = now.getMonth() + 1, y = now.getFullYear(), day = Math.floor((now - new Date(y, 0, 0)) / 864e5);
  const pool = A.filter(a => a.treasure), a = pool[day % pool.length];
  const evs = [...DAYS.filter(d => d.m === m).map(e => [e]), ...A.flatMap(x => x.events.filter(e => e.m === m).map(e => [e, x]))], [ev, by] = evs.length ? evs[day % evs.length] : [];
  const bdays = A.filter(x => typeof x.founded === 'number' && y > x.founded && (y - x.founded) % 25 === 0).sort((p, q) => p.founded - q.founded);
  return `<section class="today"><h2>Today, ${now.getDate()} ${MONTHS[m - 1]}</h2><div class="tgrid">
    ${a ? `<button type="button" class="tcard" data-id="${esc(a.id)}"><small>Garden of the day</small><b>${esc(a.name)}</b><span>${esc(a.treasure)}</span></button>` : ''}
    ${ev ? `<a class="tcard" href="#events"><small>This month: ${evs.length} events</small><b>${esc(ev.t)}</b><span>${by ? esc(by.name) : 'Gardens everywhere'}${ev.when ? ' · ' + esc(ev.when) : ''}. See all ›</span></a>` : ''}
    ${bdays.length ? `<div class="tcard"><small>Birthdays in ${y}</small>${bdays.slice(0, 5).map(x => `<button type="button" class="bday" data-id="${esc(x.id)}"><b>${esc(x.name)}</b> turns ${y - x.founded}</button>`).join('')}</div>` : ''}
  </div></section>`;
}
function deck() {
  return DECK.length ? `<section class="deck"><h2>Treasures <small>${DECK.length}</small><button type="button" id="shuffle" class="fchip">Shuffle</button></h2><p class="sub">One thing to see at each garden. Swipe through.</p><div class="cards">${DECK.map(a => `<button type="button" class="card" data-id="${esc(a.id)}"><i class="dot" style="background:${col(a.kind)}"></i><span class="tt">${esc(a.treasure)}</span><span class="pl">${esc(a.name)} · ${place(a)}</span></button>`).join('')}</div></section>` : '';
}

function passport() {
  const seen = A.filter(a => PASS.has(a.id)), by = {};
  for (const a of seen) (by[a.country] ||= []).push(a);
  const cs = Object.keys(by).sort();
  $('detail-content').innerHTML = `<h2 id="d-name">Your garden passport</h2><p class="meta">${seen.length ? `${seen.length} of ${A.length} gardens, in ${cs.length} ${cs.length === 1 ? 'country' : 'countries'}. Been to another? Open it and tap “I’ve been here”.` : 'Been to a garden? Open it and tap “I’ve been here” to get your first stamp.'}</p>
    <div class="stamps">${cs.map((c, i) => `<div class="pstamp" style="--tilt:${(i * 37 % 9) - 4}deg"><b>${esc(c)}</b>${by[c].map(a => `<button type="button" data-id="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div>`).join('')}</div>${seen.length ? '<p class="meta">Kept only in this browser.</p>' : ''}`;
  if (!$('detail').open) $('detail').showModal();
}
function confetti() {
  if (calm()) return;
  const c = document.createElement('div'), cols = Object.keys(KINDS).map(col); c.className = 'confetti'; c.setAttribute('aria-hidden', 'true');
  c.innerHTML = Array.from({ length: 90 }, () => `<i style="left:${Math.random() * 100}%;background:${cols[Math.random() * cols.length | 0]};animation-delay:${(Math.random() * .7).toFixed(2)}s;--x:${((Math.random() - .5) * 240) | 0}px;--r:${(Math.random() * 900) | 0}deg"></i>`).join('');
  ($('detail').open ? $('detail') : document.body).append(c); setTimeout(() => c.remove(), 3800);
}

function events() {
  const now = new Date().getMonth() + 1, list = shown(), q = state.q;
  const dayOk = d => !state.kind && (!q || d.t.toLowerCase().includes(q));
  const row = (e, a) => `<div class="ev${a ? '' : ' day'}"><span class="what">${e.u ? `<a href="${esc(e.u)}">${esc(e.t)}</a>` : esc(e.t)}${a ? `<button type="button" class="who" data-id="${esc(a.id)}">${esc(a.name)}, ${esc(a.city)}</button>` : '<span class="who">Gardens everywhere</span>'}</span>${e.when ? `<span class="when">${esc(e.when)}</span>` : ''}${a ? '' : '<span class="badge">Global</span>'}</div>`;
  $('months').innerHTML = Array.from({ length: 12 }, (_, i) => (now - 1 + i) % 12 + 1).map(m => {
    const rows = [...DAYS.filter(d => d.m === m && dayOk(d)).map(d => row(d)), ...list.flatMap(a => a.events.filter(e => e.m === m).map(e => row(e, a)))];
    return rows.length ? `<section class="month"><h3>${MONTHS[m - 1]}<small>${m === now ? 'this month' : ''}</small></h3><div>${rows.join('')}</div></section>` : '';
  }).join('') || '<p class="empty">No dated events match.</p>';
  $('anytime').innerHTML = ANY.map(([k, title]) => {
    const rows = list.flatMap(a => a.events.filter(e => !e.m && (k ? e.k === k : !ANY.some(([x]) => x && x === e.k))).map(e => row(e, a)));
    return rows.length ? `<div class="anyk"><h3>${esc(title)}</h3>${rows.join('')}</div>` : '';
  }).join('');
}

function detail(id, fresh) {
  const a = byId[id]; if (!a) return;
  const ev = a.events.map(e => `<li><span>${e.u ? `<a href="${esc(e.u)}">${esc(e.t)}</a>` : esc(e.t)}</span><span class="when">${esc(e.when || (e.m ? 'Usually ' + MONTHS[e.m - 1] : 'Any time'))}</span></li>`).join('');
  $('detail-content').innerHTML = `<button type="button" class="stamp${fresh ? ' new' : ''}" data-stamp="${esc(id)}" aria-pressed="${PASS.has(id)}">${PASS.has(id) ? (fresh ? `Stamped · ${PASS.size}` : 'Visited ✓') : 'I’ve been here'}</button>${logo(a, 'dlg')}${kindTag(a.kind)}<h2 id="d-name">${esc(a.name)}</h2><p class="meta">${place(a)}${a.founded ? ' · since ' + esc(a.founded) : ''}${ownTag(a)}</p><p>${esc(a.about)}</p>${a.treasure ? `<p class="treasure"><b>Treasure</b>${esc(a.treasure)}</p>` : ''}<h5 class="vh">How to visit</h5><ul>${ev}</ul>
    <div class="links">${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">Official site ›</a>` : ''}<a href="https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(a.name)}" target="_blank" rel="noopener">Wikipedia ›</a>${a.wikidata ? `<a href="https://www.wikidata.org/wiki/${esc(a.wikidata)}" target="_blank" rel="noopener">Wikidata ›</a>` : ''}${a.lat != null ? `<a href="#map" data-focus="${esc(a.id)}">Show on map ›</a>` : ''}</div>`;
  $('detail-content').insertAdjacentHTML('afterbegin', photo(a.photo, true));
  if (!a.photo) $('detail-content').querySelector('.links').insertAdjacentHTML('beforeend', ADDPHOTO);
  if (!$('detail').open) $('detail').showModal();
  if (fresh && [5, 10, 25, 50, 100, A.length].includes(PASS.size)) confetti();
}

/* ---- map ---- */
const svg = $('svg'), NS = 'http://www.w3.org/2000/svg';
let vb = { x: 0, y: 0, w: GEO.W, h: GEO.H }, built = false, worldPath, dotLayer, me, raf = 0;
const node = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
function buildMap() {
  built = true;
  const has = new Set(A.map(a => NE_NAME[a.country] || a.country));
  const g = node('g', {}), grat = [];
  for (let lon = -180; lon <= 180; lon += 30) grat.push(`M${px(lon)} ${py(GEO.N)}V${py(GEO.S)}`);
  for (let lat = 60; lat >= GEO.S; lat -= 30) grat.push(`M0 ${py(lat)}H${GEO.W}`);
  svg.append(node('rect', { class: 'sea', x: 0, y: 0, width: GEO.W, height: GEO.H }), node('path', { class: 'grat', d: grat.join(''), 'vector-effect': 'non-scaling-stroke' }), node('path', { class: 'grat eq', d: `M0 ${py(0)}H${GEO.W}`, 'vector-effect': 'non-scaling-stroke' }));
  $('legend').innerHTML = Object.keys(KINDS).filter(k => A.some(a => a.kind === k)).map(k => `<span><i style="background:${col(k)}"></i>${esc(KINDS[k])}</span>`).join('') + (WORLD.length ? '<span><i class="wdot"></i>On Wikidata</span>' : '');
  for (const [name, d] of Object.entries(GEO.countries)) { const p = node('path', { d, class: 'land' + (has.has(name) ? ' has' : '') }); p.append(node('title', {})); p.firstChild.textContent = name; g.append(p); }
  worldPath = node('path', { class: 'w', d: '', fill: 'none', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
  worldPath.style.stroke = 'currentColor';
  dotLayer = node('g', {});
  me = node('circle', { class: 'me', r: 2.5, 'vector-effect': 'non-scaling-stroke' }); me.style.display = 'none';
  svg.append(g, worldPath, dotLayer, me);
  worldD(); showMe();
  setVB();
}
function dots() {
  if (!built) return;
  const n = WV.length + shown().filter(a => a.lat != null).length, nc = new Set([...WV.map(w => w[3]), ...shown().map(a => a.country)]).size;
  $('maphead').innerHTML = `<b>${n.toLocaleString()}</b><span>gardens on the map · ${nc} ${nc === 1 ? 'country' : 'countries'}</span>`;
  dotLayer.replaceChildren(...shown().filter(a => a.lat != null).map(a => { const c = node('circle', { class: 'c', cx: px(a.lon).toFixed(2), cy: py(a.lat).toFixed(2), r: 1, fill: col(a.kind), tabindex: 0, style: `animation-delay:${(Math.random() * -2.6).toFixed(2)}s`, 'data-id': a.id, role: 'button', 'aria-label': `${a.name}, ${a.city}` }); return c; }));
  setVB();
}
function setVB() {
  vb.w = Math.max(GEO.W / 40, Math.min(GEO.W, vb.w)); vb.h = vb.w * GEO.H / GEO.W;
  vb.x = Math.max(-vb.w / 2, Math.min(GEO.W - vb.w / 2, vb.x)); vb.y = Math.max(-vb.h / 2, Math.min(GEO.H - vb.h / 2, vb.y));
  svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  cancelAnimationFrame(raf); raf = requestAnimationFrame(afterMove);
}
function afterMove() {
  const k = GEO.W / vb.w, r = Math.min(6, 2.6 + k * .5) / (svg.getScreenCTM()?.a || 1);
  for (const c of dotLayer.children) c.setAttribute('r', r.toFixed(3));
  me.setAttribute('r', (r * 1.3).toFixed(3));
  worldPath.style.strokeWidth = Math.min(4, 1.6 + k * .25) + 'px';
  worldPath.style.display = $('world-toggle').checked ? '' : 'none';
  const inside = (lat, lon) => { const x = px(lon), y = py(lat); return x >= vb.x && x <= vb.x + vb.w && y >= vb.y && y <= vb.y + vb.h; };
  const here = shown().filter(a => a.lat != null && inside(a.lat, a.lon)).sort((x, y) => x.name.localeCompare(y.name));
  const wl = $('world-toggle').checked ? WV.filter(p => inside(p[1], p[2])) : [], w = wl.length;
  $('inview-title').textContent = `In view: ${here.length} on the wall${w ? `, ${w.toLocaleString()} on the world map` : ''}`;
  $('inview').innerHTML = here.slice(0, 80).map(a => `<li><button type="button" data-id="${esc(a.id)}"><i class="dot" style="background:${col(a.kind)}"></i>${esc(a.name)}<span>${esc(a.city)}</span></button></li>`).join('') + (w <= 3000 ? wl.sort((x, y) => x[0].localeCompare(y[0])).slice(0, Math.max(0, 80 - here.length)).map(p => `<li><button type="button" data-w="${esc(p[4])}"><i class="dot wdot"></i>${esc(p[0])}<span>${esc(p[WC] || p[WS] || p[3] || '')}</span></button></li>`).join('') : '') || '<li class="empty">Zoom out or move the map.</li>';
}
const toSvg = (cx, cy) => { const m = svg.getScreenCTM().inverse(); return { x: m.a * cx + m.c * cy + m.e, y: m.b * cx + m.d * cy + m.f }; };
function zoomAt(f, cx, cy) {
  const p = cx == null ? { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 } : toSvg(cx, cy);
  const w = Math.max(GEO.W / 40, Math.min(GEO.W, vb.w / f)), s = w / vb.w;
  vb = { x: p.x - (p.x - vb.x) * s, y: p.y - (p.y - vb.y) * s, w }; setVB();
}
function fly(x, y, w, done) {
  const from = { ...vb }, to = { x: x - w / 2, y: y - w * GEO.H / GEO.W / 2, w }, t0 = performance.now(), D = calm() ? 0 : 900;
  const step = t => { const k = D ? Math.min(1, (t - t0) / D) : 1, e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    vb = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e }; setVB();
    if (k < 1) requestAnimationFrame(step); else done?.(); };
  requestAnimationFrame(step);
}
const focus = (a, done) => fly(px(a.lon), py(a.lat), GEO.W / 8, done);
const toMap = () => { if (state.view !== 'map') { history.pushState(null, '', '#map'); route(); } };
$('surprise').onclick = () => {
  const l = shown().filter(a => a.lat != null), pool = l.length ? l : A.filter(a => a.lat != null), a = pool[Math.random() * pool.length | 0];
  if ($('detail').open) $('detail').close();
  toMap(); fly(GEO.W / 2, GEO.H / 2, GEO.W * .7); setTimeout(() => focus(a, () => detail(a.id)), calm() ? 0 : 350);
};
$('passport').onclick = passport;
const km = (la1, lo1, la2, lo2) => { const r = Math.PI / 180, h = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const wpop = w => { $('pop').innerHTML = `${photo(w[WI])}<b>${esc(w[0])}</b><br>${esc([w[WC], w[WS], w[3]].filter(Boolean).join(', '))} · ${esc(KINDS[w[5]] || 'Garden')} · ${from(w)}<br>${srcA(w)}`; $('pop').hidden = false; };
const say = h => { $('place-note').innerHTML = h; };
function showMe() { if (!built) return; const p = state.near; me.style.display = p ? '' : 'none'; if (p) { me.setAttribute('cx', px(p.lon)); me.setAttribute('cy', py(p.lat)); } }
function nearMe() {
  const btns = document.querySelectorAll('.near');
  if (!navigator.geolocation) return say('This browser cannot share your location.');
  for (const b of btns) b.disabled = true; say('Finding you…');
  navigator.geolocation.getCurrentPosition(p => {
    for (const b of btns) b.disabled = false; say('');
    state.near = { lat: p.coords.latitude, lon: p.coords.longitude, r: state.near?.r || 25 }; state.country = state.st = state.city = '';
    placed();
    const near = shown().filter(a => a.lat != null && !a.approx).sort((x, y) => dist(x.lat, x.lon) - dist(y.lat, y.lon)), wn = [...WV].sort((x, y) => dist(x[1], x[2]) - dist(y[1], y[2]));
    if (state.view === 'map') {
      $('pop').innerHTML = `<b>${near.length ? `${near.length} ${near.length === 1 ? 'garden' : 'gardens'} on the wall within ${state.near.r} km` : `No garden on the wall within ${state.near.r} km yet`}${wn.length ? `, ${wn.length.toLocaleString()} on Wikidata` : ''}</b>` +
        near.slice(0, 5).map(a => `<br><button type="button" class="lnk" data-id="${esc(a.id)}">${esc(a.name)}</button>${kmTag(a.lat, a.lon)}`).join('') +
        wn.slice(0, near.length ? 3 : 6).map(w => `<br><button type="button" class="lnk" data-w="${esc(w[4])}">${esc(w[0])}</button>${kmTag(w[1], w[2])}`).join('');
      $('pop').hidden = false;
    }
    if (near.length) confetti();
  }, () => { for (const b of btns) b.disabled = false; say('Location was not shared, so places near you cannot be found.'); }, { timeout: 15000, maximumAge: 600000 });
}
$('near').onclick = nearMe; $('near-me').onclick = nearMe;
function worldD() { if (built) worldPath.setAttribute('d', WV.map(w => `M${px(w[2]).toFixed(1)} ${py(w[1]).toFixed(1)}h0`).join('')); }
function wlist() {
  if (!(placeOn() || KINDS[state.kind]) || !WV.length) return '';
  const l = state.near ? [...WV].sort((x, y) => dist(x[1], x[2]) - dist(y[1], y[2])) : [...WV].sort((x, y) => x[0].localeCompare(y[0]));
  const card = w => `<article class="wcard" data-q="${esc(w[4])}">${w[WI] ? `<img ${imgSrc(w[WI], 330)} alt="" loading="lazy" onerror="this.outerHTML='<span class=nophoto></span>'">` : `<a class="nophoto" href="https://commons.wikimedia.org/wiki/Special:UploadWizard" target="_blank" rel="noopener">No photo yet.<br><b>Add one on Wikimedia Commons ›</b></a>`}<div><b class="nm">${esc(w[0])}</b><span class="pl">${esc([w[WC], w[WS], state.country ? '' : w[3]].filter(Boolean).join(', '))}${kmTag(w[1], w[2])}</span>${kindTag(w[WK])}<p class="desc"></p><p class="links"><span class="wp"></span>${srcA(w)} <button type="button" class="lnk" data-w="${esc(w[4])}">On the map ›</button></p></div></article>`;
  return `<section class="wd"><h2 class="region">On the world map <small>${WV.length.toLocaleString()}</small></h2><p class="sub">Photos, descriptions and articles come from Wikimedia, and anyone can add a missing one.</p><div class="shelf wshelf">${l.slice(0, wMax).map(card).join('')}</div>${WV.length > wMax ? `<p class="sub"><button type="button" class="lnk" id="wmore">Show ${Math.min(120, WV.length - wMax)} more ›</button> Showing ${wMax} of ${WV.length.toLocaleString()}.</p>` : ''}</section>`;
}
const ADDPHOTO = '<a class="ask" href="https://commons.wikimedia.org/wiki/Special:UploadWizard" target="_blank" rel="noopener">No photo yet. Add one ›</a>';
// A Wikidata place opened from its card: the same dialog as the wall, with what Wikidata and Wikipedia know.
function wdetail(w) {
  const c = document.querySelector(`.wcard[data-q="${w[4]}"]`);
  $('detail-content').innerHTML = `${photo(w[WI], true)}${kindTag(w[WK])}<h2 id="d-name">${esc(w[0])}</h2><p class="meta">${esc([w[WC], w[WS], w[3]].filter(Boolean).join(', '))}${kmTag(w[1], w[2])} · ${from(w)}</p><p>${esc(c?.querySelector('.desc').textContent || '')}</p>
    <div class="links">${c?.querySelector('.wp').innerHTML || ''}${srcA(w)}<button type="button" class="lnk" data-w="${esc(w[4])}">Show on map ›</button>${w[WI] ? '' : ADDPHOTO}</div>`;
  if (!$('detail').open) $('detail').showModal();
  if (isQ(w)) fetch(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${w[4]}&property=P856&format=json&origin=*`).then(r => r.json()).then(j => {
    const url = j.claims?.P856?.[0]?.mainsnak?.datavalue?.value, links = $('detail-content').querySelector('.links');
    if (/^https?:\/\//.test(url || '') && links && $('detail').open && $('d-name').textContent === w[0]) links.insertAdjacentHTML('afterbegin', `<a href="${esc(url)}" target="_blank" rel="noopener">Official site ›</a>`);
  }).catch(() => {});
}
// Description and Wikipedia link for each card, fetched from Wikidata 50 at a time and kept for the visit.
const WIKI = new Map();
function wiki() {
  const cards = [...document.querySelectorAll('.wcard')], fill = c => { const d = WIKI.get(c.dataset.q); if (!d) return;
    c.querySelector('.desc').textContent = d.desc;
    c.querySelector('.wp').innerHTML = d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">Wikipedia ›</a> ` : `<a class="ask" href="https://en.wikipedia.org/wiki/Wikipedia:Article_wizard" target="_blank" rel="noopener">No Wikipedia article yet. Write one ›</a> `; };
  cards.forEach(fill);
  const need = cards.map(c => c.dataset.q).filter(q => /^Q\d+$/.test(q) && !WIKI.has(q));
  for (let i = 0; i < need.length; i += 50) {
    const ids = need.slice(i, i + 50); ids.forEach(q => WIKI.set(q, null));
    fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=descriptions|sitelinks/urls&languages=en&languagefallback=1&format=json&origin=*`).then(r => r.json()).then(j => {
      for (const [q, e] of Object.entries(j.entities || {})) { const links = Object.entries(e.sitelinks || {}).filter(([k]) => /^[a-z_]+wiki$/.test(k) && !/^(commons|species|meta|wikidata|sources|mediawiki)wiki$/.test(k));
        WIKI.set(q, { desc: e.descriptions?.en?.value || '', url: (links.find(([k]) => k === 'enwiki') || links[0])?.[1].url || '' }); }
      document.querySelectorAll('.wcard').forEach(fill);
    }).catch(() => ids.forEach(q => WIKI.delete(q)));
  }
}
function places() {
  const all = [...A.map(a => [ctry(a.country), a.state || '', cityOf(a)]), ...WORLD.map(w => [ctry(w[3]), w[WS] || '', w[WC] || ''])];
  const opts = (id, list, val, any) => { const c = {}; for (const x of list) if (x) c[x] = (c[x] || 0) + 1;
    $(id).innerHTML = `<option value="">${any}</option>` + Object.keys(c).sort((x, y) => x.localeCompare(y)).map(k => `<option value="${esc(k)}"${k === val ? ' selected' : ''}>${esc(k)} · ${c[k].toLocaleString()}</option>`).join(''); };
  const inC = state.country ? all.filter(p => p[0] === state.country) : [];
  opts('f-country', all.map(p => p[0]), state.country, 'All countries');
  opts('f-state', inC.map(p => p[1]), state.st, 'All states');
  opts('f-city', inC.filter(p => !state.st || p[1] === state.st).map(p => p[2]), state.city, 'All cities');
  $('f-state').disabled = $('f-city').disabled = !state.country;
  $('f-radius').hidden = !state.near; $('f-radius').value = state.near?.r || 25; $('f-clear').hidden = !placeOn();
}
function worldView() { wMax = 120; WV = WORLD.filter(w => wMatches(w)); }
function placed() {
  places(); render(); showMe();
  if (state.view === 'map') fitPlace(); else refit = placeOn();
}
function fitPlace() {
  if (!built || !placeOn()) return;
  if (state.near) return fly(px(state.near.lon), py(state.near.lat), Math.max(GEO.W / 40, 3 * state.near.r / 111 * GEO.W / 360));
  const pts = [...shown().filter(a => a.lat != null && !a.approx).map(a => [a.lat, a.lon]), ...WV.map(w => [w[1], w[2]])];
  if (!pts.length) return;
  // Trim the outermost 2% so one overseas territory does not zoom the map out to the whole world.
  const q = (l, f) => l.sort((x, y) => x - y)[Math.floor(f * (l.length - 1))], xs = pts.map(p => px(p[1])), ys = pts.map(p => py(p[0]));
  const x0 = q(xs, .02), x1 = q(xs, .98), y0 = q(ys, .02), y1 = q(ys, .98);
  fly((x0 + x1) / 2, (y0 + y1) / 2, Math.max(GEO.W / 40, (x1 - x0) * 1.4, (y1 - y0) * 1.4 * GEO.W / GEO.H));
}
$('places').addEventListener('change', e => {
  const id = e.target.id, v = e.target.value;
  if (id === 'f-radius') state.near.r = +v;
  else { state.near = null; if (id === 'f-country') { state.country = v; state.st = state.city = ''; } if (id === 'f-state') { state.st = v; state.city = ''; } if (id === 'f-city') state.city = v; }
  placed();
});
$('f-clear').onclick = () => { state.country = state.st = state.city = ''; state.near = null; say(''); $('pop').hidden = true; placed(); };
const ptrs = new Map(); let moved = 0, pinch = 0;
svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.pow(1.0018, -e.deltaY), e.clientX, e.clientY); }, { passive: false });
svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; pinch = 0; svg.classList.add('drag'); });
svg.addEventListener('pointermove', e => {
  const last = ptrs.get(e.pointerId); if (!last) return;
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [c, d] = [...ptrs.values()], d1 = Math.hypot(c.x - d.x, c.y - d.y);
    if (d0) zoomAt(d1 / d0, (c.x + d.x) / 2, (c.y + d.y) / 2); moved += 10; pinch = 1; return;
  }
  const s = 1 / (svg.getScreenCTM()?.a || 1); vb.x -= (e.clientX - last.x) * s; vb.y -= (e.clientY - last.y) * s;
  moved += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); setVB();
});
const up = e => { ptrs.delete(e.pointerId); if (!ptrs.size) svg.classList.remove('drag'); };
svg.addEventListener('pointerup', e => {
  up(e); if (moved > 6 || pinch) return;
  const hit = document.elementFromPoint(e.clientX, e.clientY), id = hit?.dataset?.id; if (id) return detail(id);
  if (!$('world-toggle').checked || !WORLD.length) return ($('pop').hidden = true);
  const p = toSvg(e.clientX, e.clientY), tol = 12 / (svg.getScreenCTM()?.a || 1);
  let best = null, bd = tol * tol;
  for (const w of WV) { const dx = px(w[2]) - p.x, dy = py(w[1]) - p.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = w; } }
  $('pop').hidden = !best;
  if (best) wpop(best);
});
svg.addEventListener('pointercancel', up);
svg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.id) detail(e.target.dataset.id); });
$('zin').onclick = () => zoomAt(1.6); $('zout').onclick = () => zoomAt(1 / 1.6); $('zreset').onclick = () => { vb = { x: 0, y: 0, w: GEO.W }; setVB(); };
$('world-toggle').onchange = afterMove;
new ResizeObserver(() => built && afterMove()).observe($('mapwrap'));

/* ---- routing and events ---- */
function render() { worldView(); worldD(); chips(); wall(); events(); dots(); document.querySelectorAll('.cards').forEach(hintScroll); }
// Strips that scroll sideways get ‹ › buttons, shown only on the edge that has more; data-more names those edges.
// The buttons are hidden from screen readers and Tab: Tab still reaches every item, and focus scrolls it into view.
function hintScroll(strip) {
  if (strip.dataset.more != null) return;
  const arrows = [-1, 1].map(step => { const b = document.createElement('button'); b.type = 'button'; b.className = `more ${step < 0 ? 'prev' : 'next'}`; b.textContent = step < 0 ? '‹' : '›'; b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); b.onclick = () => strip.scrollBy({ left: step * strip.clientWidth * 0.7, behavior: 'smooth' }); return b; });
  const update = () => {
    if (!strip.contains(arrows[0])) strip.prepend(arrows[0]), strip.append(arrows[1]);
    strip.dataset.more = [strip.scrollLeft > 2 && 'left', strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2 && 'right'].filter(Boolean).join(' ');
  };
  strip.addEventListener('scroll', update, { passive: true });
  strip.addEventListener('focusin', e => e.target.matches(':focus-visible') && e.target.scrollIntoView({ block: 'nearest', inline: 'center' }));
  new ResizeObserver(update).observe(strip);
  new MutationObserver(update).observe(strip, { childList: true });
  update();
}
['kinds', 'places'].forEach(id => hintScroll($(id))); hintScroll(document.querySelector('.tabs'));
function route() {
  const h = location.hash.slice(1) || 'wall', open = h.startsWith('a-') && h.slice(2);
  state.view = ['wall', 'map', 'events', 'about'].includes(h) ? h : state.view;
  for (const v of ['wall', 'map', 'events', 'about']) $(v).hidden = v !== state.view;
  // the footer ends the page's scrolling content, instead of staying pinned to the bottom of the window
  ($(state.view).querySelector('.scroll-y') || $(state.view)).append(document.querySelector('.sok'));
  for (const a of document.querySelectorAll('.tabs a')) a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + state.view);
  $('kinds').hidden = $('places').hidden = state.view === 'about';
  if (state.view === 'map' && !built) { buildMap(); dots(); }
  if (state.view === 'map') afterMove();
  if (state.view === 'map' && refit) { refit = false; fitPlace(); }
  if (open) detail(open); else if ($('detail').open) $('detail').close();
}
document.addEventListener('click', e => {
  // Stamps only on the viewer's say-so; tapping again takes the stamp back off.
  const s = e.target.closest('[data-stamp]'); if (s) { const id = s.dataset.stamp, add = !PASS.has(id); if (add) PASS.add(id); else PASS.delete(id); savePass(); detail(id, add); return; }
  const wb = e.target.closest('button[data-w]'); if (wb) { const w = WV.find(x => x[4] === wb.dataset.w); if (w) { $('detail').close(); toMap(); fly(px(w[2]), py(w[1]), GEO.W / 40); wpop(w); } return; }
  if (e.target.closest('#shuffle')) { shuffle(DECK); wall(); return; }
  const wc = e.target.closest('.wcard'); if (wc && !e.target.closest('a, button')) { const w = WV.find(x => x[4] === wc.dataset.q); if (w) wdetail(w); return; }
  if (e.target.id === 'wmore') { wMax += 120; wall(); return; }
  const k = e.target.closest('.fchip'); if (k) { state.kind = k.dataset.k; render(); return; }
  const f = e.target.closest('[data-focus]'); if (f) { $('detail').close(); const a = byId[f.dataset.focus]; setTimeout(() => { if (!built) { buildMap(); dots(); } focus(a); }, 0); return; }
  const b = e.target.closest('button[data-id]'); if (b) { if (state.view === 'map' && b.closest('.inview')) focus(byId[b.dataset.id]); detail(b.dataset.id); }
});
$('q').addEventListener('input', e => { state.q = e.target.value.trim().toLowerCase(); render(); });
$('detail').addEventListener('click', e => { if (e.target === $('detail')) $('detail').close(); });
addEventListener('hashchange', route);
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

Promise.all([fetch('data/gardens.json').then(r => r.json()), fetch('data/world-gardens.json').then(r => r.ok ? r.json() : { gardens: [] }).catch(() => ({ gardens: [] })), fetch('data/logos.json').then(r => r.ok ? r.json() : {}).catch(() => ({})), Promise.resolve({}), fetch('data/photos.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))]).then(([wallData, world, logos, iima, photos]) => {
  LOGOS = logos; PHOTOS = photos;
  const onWall = new Set(wallData.gardens.map(a => a.wikidata).filter(Boolean));
  A = wallData.gardens.map(a => ({ ...a, events: a.events || [] })); DAYS = wallData.days || []; const dup = sameAs(A); WORLD = [...(world.gardens || []), ...(iima.gardens || [])].filter(w => !onWall.has(w[4]) && !dup(w[0], w[1], w[2])); WV = WORLD; WC = (world.fields || []).indexOf('city'); WS = (world.fields || []).indexOf('state'); WI = (world.fields || []).indexOf('image'); WK = (world.fields || []).indexOf('kind');
  byId = Object.fromEntries(A.map(a => [a.id, a])); DECK = shuffle(A.filter(a => a.treasure)); savePass();
  $('n-wall').textContent = A.length; $('n-countries').textContent = new Set(A.map(a => a.country)).size;
  $('n-world').textContent = WORLD.length ? `${WORLD.length.toLocaleString()} as of ${world.retrieved}` : 'filled in by the weekly refresh';
  $('world-toggle').parentElement.hidden = !WORLD.length;
  $('map-note').textContent = `Coloured dots are the ${A.filter(a => a.lat != null).length} gardens on the wall. ${WORLD.length ? `Small dots are the ${WORLD.length.toLocaleString()} gardens on Wikidata with a location.` : 'A layer with every garden on Wikidata appears after the weekly refresh.'} Scroll or pinch to zoom, drag to move, tap a dot to open it.`;
  $('loading').hidden = true; places(); render(); route();
}).catch(() => { $('loading').textContent = 'Could not load the gardens. Check your connection and reload.'; });

const swap = document.querySelector('.swap');
setInterval(() => { swap.classList.add('out'); setTimeout(() => { swap.textContent = swap.textContent === 'Wall' ? 'World' : 'Wall'; swap.classList.remove('out'); }, 250); }, 3500);
// On phones the brand row scrolls away and the tabs and chips stay pinned.
const pin = () => { document.querySelector('.fbar').style.top = matchMedia('(max-width: 760px)').matches ? -(document.querySelector('.brand').offsetHeight + 6) + 'px' : ''; };
addEventListener('resize', pin); pin();
// Phones: the name, search and tabs stay on top while scrolling; the filter rows below them scroll away (see .fbar in style.css).
{ const brand = document.querySelector('.fbar .brand'), tabs = document.querySelector('.fbar .tabs');
  new ResizeObserver(() => { tabs.style.top = `${brand.offsetHeight}px`; }).observe(brand); }
if ('serviceWorker' in navigator && window.top === window && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
