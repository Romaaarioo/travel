import * as maplibregl from '../../vendor/maplibre-gl.js';

const STYLE_URL = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

const COLORS = {
  light: { visited: '#FF5B36', wish: '#3B74F5', ink: '#161513', halo: '#FFFFFF', muted: '#A4A098', bg: '#F4F3EF', fillVisited: 'rgba(255, 91, 54, 0.2)', fillWish: 'rgba(59, 116, 245, 0.12)' },
  dark: { visited: '#FF6F4D', wish: '#6E9BFF', ink: '#F3F2EE', halo: '#0E0E0F', muted: '#66645E', bg: '#0E0E0F', fillVisited: 'rgba(255, 111, 77, 0.24)', fillWish: 'rgba(110, 155, 255, 0.16)' },
};

const EMPTY = { type: 'FeatureCollection', features: [] };
const SOURCE_IDS = ['ru-cities', 'world-countries', 'world-points', 'country-labels', 'trail', 'selection'];
const RU_LAYERS = ['ru-dots', 'ru-visited', 'ru-wish', 'hit-ru', 'label-ru'];
const WORLD_LAYERS = ['world-fill', 'world-border', 'world-visited-border', 'world-wish-border', 'world-visited', 'world-wish', 'hit-world', 'label-world', 'label-country'];
const PICK_LAYERS = ['hit-world', 'hit-ru', 'world-fill'];

async function resolveStyle(theme) {
  try {
    const res = await fetch(STYLE_URL[theme], { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { style: STYLE_URL[theme] };
  } catch (err) {
    console.warn('Карта: стиль недоступен, показываю без подложки', err);
    return {
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': COLORS[theme].bg } }] },
    };
  }
}

function layerDefs(c, glyphs) {
  const radiusDot = ['interpolate', ['linear'], ['zoom'], 2, 1.4, 6, 2.8, 10, 4.5];
  const radiusMark = ['interpolate', ['linear'], ['zoom'], 2, 4.5, 6, 6, 10, 8];
  const label = {
    'text-field': ['get', 'name'],
    'text-font': ['Noto Sans Regular'],
    'text-size': 12,
    'text-anchor': 'top',
    'text-offset': [0, 0.9],
    'text-optional': true,
  };
  const labelPaint = { 'text-color': c.ink, 'text-halo-color': c.halo, 'text-halo-width': 1.5 };
  const defs = [
    { id: 'world-fill', type: 'fill', source: 'world-countries', paint: { 'fill-color': ['match', ['get', 'st'], 'v', c.fillVisited, 'w', c.fillWish, 'rgba(0, 0, 0, 0)'] } },
    { id: 'world-border', type: 'line', source: 'world-countries', paint: { 'line-color': c.muted, 'line-width': 0.6, 'line-opacity': 0.7 } },
    { id: 'world-visited-border', type: 'line', source: 'world-countries', filter: ['==', ['get', 'st'], 'v'], paint: { 'line-color': c.visited, 'line-width': 1.4 } },
    { id: 'world-wish-border', type: 'line', source: 'world-countries', filter: ['==', ['get', 'st'], 'w'], paint: { 'line-color': c.wish, 'line-width': 1.4, 'line-dasharray': [2, 2] } },
    { id: 'ru-dots', type: 'circle', source: 'ru-cities', filter: ['==', ['get', 'st'], ''], paint: { 'circle-color': c.muted, 'circle-radius': radiusDot, 'circle-opacity': 0.9 } },
    { id: 'trail', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.ink, 'line-width': 1.6, 'line-opacity': 0.55, 'line-dasharray': [1.2, 1.6] } },
    { id: 'ru-visited', type: 'circle', source: 'ru-cities', filter: ['==', ['get', 'st'], 'v'], paint: { 'circle-color': c.visited, 'circle-radius': radiusMark, 'circle-stroke-color': c.halo, 'circle-stroke-width': 1.5 } },
    { id: 'ru-wish', type: 'circle', source: 'ru-cities', filter: ['==', ['get', 'st'], 'w'], paint: { 'circle-color': c.halo, 'circle-radius': radiusMark, 'circle-stroke-color': c.wish, 'circle-stroke-width': 2.2 } },
    { id: 'world-visited', type: 'circle', source: 'world-points', filter: ['==', ['get', 'st'], 'v'], paint: { 'circle-color': c.visited, 'circle-radius': radiusMark, 'circle-stroke-color': c.halo, 'circle-stroke-width': 1.5 } },
    { id: 'world-wish', type: 'circle', source: 'world-points', filter: ['==', ['get', 'st'], 'w'], paint: { 'circle-color': c.halo, 'circle-radius': radiusMark, 'circle-stroke-color': c.wish, 'circle-stroke-width': 2.2 } },
    { id: 'selection', type: 'circle', source: 'selection', paint: { 'circle-radius': 12, 'circle-color': 'rgba(0, 0, 0, 0)', 'circle-stroke-color': c.ink, 'circle-stroke-width': 2 } },
    { id: 'hit-ru', type: 'circle', source: 'ru-cities', paint: { 'circle-radius': 14, 'circle-opacity': 0 } },
    { id: 'hit-world', type: 'circle', source: 'world-points', paint: { 'circle-radius': 14, 'circle-opacity': 0 } },
  ];
  if (glyphs) {
    defs.push(
      { id: 'label-ru', type: 'symbol', source: 'ru-cities', filter: ['!=', ['get', 'st'], ''], layout: label, paint: labelPaint },
      { id: 'label-world', type: 'symbol', source: 'world-points', layout: label, paint: labelPaint },
      { id: 'label-country', type: 'symbol', source: 'country-labels', layout: { ...label, 'text-anchor': 'center', 'text-offset': [0, 0] }, paint: labelPaint },
    );
  }
  return defs;
}

export async function createMap({ container, theme: initialTheme, onPick }) {
  let theme = initialTheme;
  let section = 'ru';
  let data = null;
  let cursorBound = false;
  const first = await resolveStyle(theme);

  const map = new maplibregl.Map({
    container,
    style: first.style,
    center: [96, 62],
    zoom: 2.2,
    minZoom: 1.2,
    maxZoom: 11,
    renderWorldCopies: false,
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');

  const setVisibility = (id, on) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  };

  function applySection() {
    const ru = section === 'ru';
    RU_LAYERS.forEach((id) => setVisibility(id, ru));
    WORLD_LAYERS.forEach((id) => setVisibility(id, !ru));
  }

  function applyData() {
    if (!data) return;
    const put = { 'ru-cities': data.ruCities, 'world-countries': data.countries, 'world-points': data.points, 'country-labels': data.labels, trail: data.trail, selection: data.selection };
    for (const [id, fc] of Object.entries(put)) {
      const source = map.getSource(id);
      if (source) source.setData(fc);
    }
  }

  function pickAt(point) {
    const layers = PICK_LAYERS.filter((id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
    if (!layers.length) return null;
    const [hit] = map.queryRenderedFeatures(point, { layers });
    if (!hit) return null;
    if (hit.layer.id === 'hit-ru') return { kind: 'ru', id: hit.properties.id };
    if (hit.layer.id === 'hit-world') return { kind: 'point', id: hit.properties.id };
    return { kind: 'country', iso: hit.properties.iso };
  }

  function bindCursor() {
    if (cursorBound) return;
    cursorBound = true;
    for (const id of PICK_LAYERS) {
      map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
    }
  }

  function build() {
    const glyphs = Boolean(map.getStyle()?.glyphs);
    for (const id of SOURCE_IDS) {
      if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
    }
    for (const def of layerDefs(COLORS[theme], glyphs)) {
      if (!map.getLayer(def.id)) map.addLayer(def);
    }
    bindCursor();
    applySection();
    applyData();
  }

  map.on('style.load', build);
  map.on('click', (e) => onPick?.(pickAt(e.point)));

  return {
    setSection(next) {
      section = next;
      applySection();
    },
    async setTheme(next) {
      if (next === theme) return;
      theme = next;
      const resolved = await resolveStyle(theme);
      map.setStyle(resolved.style, { diff: false });
    },
    update(next) {
      data = next;
      applyData();
    },
    fitBounds(bounds, padding) {
      map.fitBounds(bounds, { padding, duration: 800, maxZoom: 9 });
    },
    flyTo(lon, lat, zoom, padding) {
      map.flyTo({ center: [lon, lat], zoom, padding, duration: 900 });
    },
    resize() {
      map.resize();
    },
  };
}
