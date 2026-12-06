import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = { 'User-Agent': 'SledyTravelBuild/1.0 (personal project)' };
const today = new Date().toISOString().slice(0, 10);
const round = (n, digits = 4) => Math.round(n * 10 ** digits) / 10 ** digits;

async function sparql(query) {
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { ...UA, Accept: 'application/sparql-results+json' } });
  if (!res.ok) throw new Error(`Wikidata HTTP ${res.status}`);
  const json = await res.json();
  return json.results.bindings.map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value.value])),
  );
}

const cityRows = await sparql(`
SELECT ?item ?name ?coord ?pop WHERE {
  VALUES ?type { wd:Q7930989 wd:Q515 wd:Q3957 wd:Q1549591 }
  ?item wdt:P31 ?type ; wdt:P17 wd:Q159 ; wdt:P625 ?coord ; rdfs:label ?name .
  FILTER(LANG(?name) = "ru")
  OPTIONAL { ?item wdt:P1082 ?pop . }
}`);

const regionRows = await sparql(`
SELECT ?item ?iso ?regName WHERE {
  VALUES ?type { wd:Q7930989 wd:Q515 wd:Q3957 wd:Q1549591 }
  ?item wdt:P31 ?type ; wdt:P17 wd:Q159 .
  ?item wdt:P131+ ?reg . ?reg wdt:P300 ?iso . FILTER(STRSTARTS(?iso, "RU-"))
  ?reg rdfs:label ?regName . FILTER(LANG(?regName) = "ru")
}`);

const regionOf = new Map();
for (const row of regionRows) {
  const id = row.item.split('/').pop();
  if (!regionOf.has(id)) regionOf.set(id, { id: row.iso, name: row.regName });
}

const cityMap = new Map();
for (const row of cityRows) {
  const id = row.item.split('/').pop();
  const match = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(row.coord);
  if (!match) continue;
  const pop = Number(row.pop || 0);
  const current = cityMap.get(id);
  if (current) {
    current.pop = Math.max(current.pop, pop);
    continue;
  }
  cityMap.set(id, { id, name: row.name, lon: Number(match[1]), lat: Number(match[2]), pop, region: regionOf.get(id) || null });
}

const OVERRIDES = {
  Москва: { id: 'RU-MOW', name: 'Москва' },
  'Санкт-Петербург': { id: 'RU-SPE', name: 'Санкт-Петербург' },
  Луганск: { id: 'RU-LNR', name: 'Луганская Народная Республика' },
  Канаш: { id: 'RU-CU', name: 'Чувашская Республика' },
  Люберцы: { id: 'RU-MOS', name: 'Московская область' },
};
const CRIMEA = ['Евпатория', 'Алушта', 'Ялта', 'Саки', 'Судак', 'Феодосия', 'Керчь', 'Бахчисарай', 'Инкерман', 'Алупка', 'Армянск'];
for (const c of cityMap.values()) {
  if (c.region) continue;
  if (OVERRIDES[c.name]) c.region = OVERRIDES[c.name];
  else if (CRIMEA.includes(c.name)) c.region = { id: 'RU-CR', name: 'Республика Крым' };
}

const EXCLUDE = new Set(['СберСити', 'Хаджи-Тархан']);
const withRegion = [...cityMap.values()].filter((c) => c.region && !EXCLUDE.has(c.name));
const withoutRegion = [...cityMap.values()].filter((c) => !c.region);
console.log(`cities: ${cityMap.size}, with region: ${withRegion.length}, without: ${withoutRegion.length}`);
console.log('without region:', withoutRegion.map((c) => c.name).join(', '));

const regionsById = new Map(withRegion.map((c) => [c.region.id, c.region]));
const regions = [...regionsById.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
const regionIndex = new Map(regions.map((r, i) => [r.id, i]));

const cities = withRegion
  .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  .map((c) => ({ id: c.id, name: c.name, r: regionIndex.get(c.region.id), lat: round(c.lat), lon: round(c.lon), pop: c.pop }));

await mkdir(join(root, 'data'), { recursive: true });
await writeFile(join(root, 'data', 'ru-cities.json'), JSON.stringify({ generated: today, source: 'Wikidata (CC0)', regions, cities }));
console.log(`ru-cities.json: ${cities.length} cities, ${regions.length} regions`);

const NE_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson';
const geo = await (await fetch(NE_URL, { headers: UA })).json();

const CONTINENTS = {
  Africa: 'Африка',
  Antarctica: 'Антарктида',
  Asia: 'Азия',
  Europe: 'Европа',
  'North America': 'Северная Америка',
  Oceania: 'Океания',
  'South America': 'Южная Америка',
};

const prop = (p, key) => p[key] ?? p[key.toLowerCase()];

function roundCoords(node) {
  return typeof node[0] === 'number' ? [round(node[0], 2), round(node[1], 2)] : node.map(roundCoords);
}

function bboxCenter(node, box = [Infinity, Infinity, -Infinity, -Infinity]) {
  if (typeof node[0] === 'number') {
    box[0] = Math.min(box[0], node[0]);
    box[1] = Math.min(box[1], node[1]);
    box[2] = Math.max(box[2], node[0]);
    box[3] = Math.max(box[3], node[1]);
  } else node.forEach((child) => bboxCenter(child, box));
  return box;
}

const features = geo.features.map((f) => {
  const p = f.properties;
  const iso2 = prop(p, 'ISO_A2') !== '-99' ? prop(p, 'ISO_A2') : prop(p, 'ISO_A2_EH');
  const iso = iso2 && iso2 !== '-99' ? iso2 : prop(p, 'ADM0_A3');
  const [minX, minY, maxX, maxY] = bboxCenter(f.geometry.coordinates);
  const labelX = prop(p, 'LABEL_X') ?? (minX + maxX) / 2;
  const labelY = prop(p, 'LABEL_Y') ?? (minY + maxY) / 2;
  return {
    type: 'Feature',
    properties: {
      iso,
      name: prop(p, 'NAME_RU') || prop(p, 'NAME'),
      nameEn: prop(p, 'NAME'),
      continent: CONTINENTS[prop(p, 'CONTINENT')] || 'Океан',
      sov: prop(p, 'TYPE') === 'Sovereign country' || prop(p, 'TYPE') === 'Country',
      lat: round(labelY, 3),
      lon: round(labelX, 3),
    },
    geometry: { type: f.geometry.type, coordinates: roundCoords(f.geometry.coordinates) },
  };
});

await writeFile(join(root, 'data', 'countries.geojson'), JSON.stringify({ type: 'FeatureCollection', features }));
console.log(`countries.geojson: ${features.length} features, sovereign: ${features.filter((f) => f.properties.sov).length}`);
