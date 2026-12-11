// Build geo.js: country outlines (Natural Earth 1:110m via world-atlas), equirectangular, latitude 85 to -60, cut at the antimeridian by d3-geo.
// Run from the repo root after `npm i world-atlas@2 topojson-client@3 d3-geo@3`: node tools/geo.mjs
import fs from 'node:fs';
import { feature } from 'topojson-client';
import { geoEquirectangular, geoPath } from 'd3-geo';
const topo = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-110m.json'));
const W = 1000, N = 85, S = -60, H = W * (N - S) / 360;
// Scale so 360° spans W; translate so lon -180 → 0 and lat N → 0, matching px()/py() in app.js.
const proj = geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, (N / 360) * W]).precision(0.1);
const path = geoPath(proj).digits(1);
const out = {};
for (const f of feature(topo, topo.objects.countries).features) if (f.properties.name !== 'Antarctica') out[f.properties.name] = path(f);
fs.writeFileSync(process.argv[2] || 'geo.js', `// Country outlines from Natural Earth (public domain) via world-atlas, equirectangular, latitude ${N} to ${S}.\nconst GEO = { W: ${W}, H: ${H.toFixed(2)}, N: ${N}, S: ${S}, countries: ${JSON.stringify(out)} };\n`);
console.log(Object.keys(out).length);
