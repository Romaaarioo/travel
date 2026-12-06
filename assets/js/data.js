import { norm } from './util.js';

let ru = null;
let world = null;
const onlineCache = new Map();

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

function bboxOf(geometry) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const walk = (node) => {
    if (typeof node[0] === 'number') {
      minX = Math.min(minX, node[0]);
      maxX = Math.max(maxX, node[0]);
      minY = Math.min(minY, node[1]);
      maxY = Math.max(maxY, node[1]);
    } else {
      node.forEach(walk);
    }
  };
  walk(geometry.coordinates);
  return [[minX, minY], [maxX, maxY]];
}

export async function loadData() {
  if (ru && world) return { ru, world };
  const [ruRaw, geo] = await Promise.all([
    getJSON('data/ru-cities.json'),
    getJSON('data/countries.geojson'),
  ]);
  const cities = ruRaw.cities.map((c) => ({ ...c, _n: norm(c.name) }));
  ru = {
    regions: ruRaw.regions,
    cities,
    cityById: new Map(cities.map((c) => [c.id, c])),
  };
  const countries = geo.features.map((f) => ({
    ...f.properties,
    geometry: f.geometry,
    bbox: bboxOf(f.geometry),
    _n: norm(`${f.properties.name} ${f.properties.nameEn}`),
  }));
  world = {
    countries,
    byIso: new Map(countries.map((c) => [c.iso, c])),
    totalSovereign: countries.filter((c) => c.sov).length,
  };
  return { ru, world };
}

export function searchRu(query, limit = 40) {
  const q = norm(query);
  const byPop = (a, b) => (b.pop || 0) - (a.pop || 0);
  if (!q) return [...ru.cities].sort(byPop).slice(0, limit);
  const starts = [];
  const inside = [];
  for (const c of ru.cities) {
    if (c._n.startsWith(q)) starts.push(c);
    else if (c._n.includes(q)) inside.push(c);
  }
  return [...starts.sort(byPop), ...inside.sort(byPop)].slice(0, limit);
}

export function searchCountries(query, limit = 8) {
  const q = norm(query);
  if (!q) return [];
  const hits = world.countries.filter((c) => c._n.includes(q));
  return hits.sort((a, b) => Number(b.sov) - Number(a.sov)).slice(0, limit);
}

export async function searchOnline(query) {
  const key = norm(query);
  if (onlineCache.has(key)) return onlineCache.get(key);
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&dedupe=1&limit=8&accept-language=ru&q='
    + encodeURIComponent(query);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const raw = await res.json();
  const items = raw
    .filter((r) => r.addresstype !== 'country' && r.address?.country_code !== 'ru')
    .map((r) => {
      const a = r.address || {};
      return {
        ref: `osm:${r.osm_type}:${r.osm_id}`,
        name: r.name || r.display_name.split(',')[0],
        sub: [a.state || a.region || a.county, a.country].filter(Boolean).join(', '),
        cc: (a.country_code || '').toUpperCase(),
        lat: Number(r.lat),
        lon: Number(r.lon),
      };
    });
  onlineCache.set(key, items);
  return items;
}
