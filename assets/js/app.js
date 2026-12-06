import { getState, subscribe, addPlace, updatePlace, removePlace, findPlace, findByRef, setPref, exportJSON, importJSON, resetPlaces } from './store.js';
import { loadData, searchRu, searchCountries, searchOnline } from './data.js';
import { createMap } from './map.js';
import { ICON } from './icons.js';
import * as V from './views.js';
import { $, $$, debounce, isNum, norm, uid } from './util.js';

const APP_VERSION = '1.0.0';
const SORT_LABEL = { name: 'По имени', date: 'По дате', rating: 'По оценке' };
const SORT_NEXT = { name: 'date', date: 'rating', rating: 'name' };
const RU_BOUNDS = [[19.5, 41], [180, 77]];
const WORLD_BOUNDS = [[-160, -50], [170, 72]];
const SHEET_ORDER = ['peek', 'half', 'full'];
const desktop = matchMedia('(min-width: 900px)');
const darkMode = matchMedia('(prefers-color-scheme: dark)');

const ui = {
  section: 'ru',
  status: 'visited',
  query: '',
  sort: 'name',
  trail: true,
  selected: null,
  sheet: 'peek',
  data: null,
  map: null,
  addStatus: 'visited',
  online: [],
  onlineFor: '',
  onlineState: 'idle',
  swReg: null,
};

const isDesktop = () => desktop.matches;
const regionName = (city) => ui.data.ru.regions[city.r]?.name || '';

function sheetHeight(state) {
  const vh = window.innerHeight;
  if (state === 'half') return Math.round(vh * 0.5);
  if (state === 'full') return Math.round(vh * 0.86);
  return 188;
}

function setSheet(state) {
  ui.sheet = state;
  document.documentElement.style.setProperty('--sheet-h', `${sheetHeight(state)}px`);
  $('#app').dataset.sheet = state;
}

function resolvedTheme() {
  const pref = getState().prefs.theme;
  return pref === 'system' ? (darkMode.matches ? 'dark' : 'light') : pref;
}

function applyTheme() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'dark' ? '#0E0E0F' : '#F4F3EF');
  ui.map?.setTheme(theme);
}

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2300);
}

function openModal(title, html) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  $('#modal').hidden = false;
}

function closeModal() {
  $('#modal').hidden = true;
  $('#modalBody').innerHTML = '';
}

function visibleItems() {
  const q = norm(ui.query);
  const items = getState().places.filter((p) => p.section === ui.section && p.status === ui.status
    && (!q || norm(`${p.name} ${p.sub}`).includes(q)));
  const byName = (a, b) => a.name.localeCompare(b.name, 'ru');
  if (ui.sort === 'date') return items.sort((a, b) => (b.date || '').localeCompare(a.date || '') || byName(a, b));
  if (ui.sort === 'rating') return items.sort((a, b) => (b.rating || 0) - (a.rating || 0) || byName(a, b));
  return items.sort(byName);
}

function computeMetrics() {
  const { ru, world } = ui.data;
  const places = getState().places;
  const ruVisited = places.filter((p) => p.section === 'ru' && p.status === 'visited');
  const ruWish = places.filter((p) => p.section === 'ru' && p.status === 'wish');
  const cities = new Set(ruVisited.map((p) => p.ref));
  const regions = new Set([...cities].map((id) => ru.cityById.get(id)?.r).filter((r) => r !== undefined));
  const worldVisited = places.filter((p) => p.section === 'world' && p.status === 'visited');
  const worldWish = places.filter((p) => p.section === 'world' && p.status === 'wish');
  const iso = new Set(worldVisited.map((p) => (p.kind === 'country' ? p.ref : p.country)).filter(Boolean));
  if (cities.size) iso.add('RU');
  const continents = new Set([...iso].map((code) => world.byIso.get(code)?.continent)
    .filter((c) => c && c !== 'Антарктида' && c !== 'Океан'));
  return {
    ruVisited: cities.size,
    ruTotal: ru.cities.length,
    ruRegions: regions.size,
    ruRegionsTotal: ru.regions.length,
    ruWish: new Set(ruWish.map((p) => p.ref)).size,
    worldCountries: iso.size,
    worldTotal: world.totalSovereign,
    continents: continents.size,
    worldCities: worldVisited.filter((p) => p.kind !== 'country').length,
    worldWish: worldWish.length,
  };
}

const point = (lon, lat, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lon, lat] } });

function selectedCoords() {
  const s = ui.selected;
  if (!s) return null;
  if (s.type === 'place') {
    const p = findPlace(s.id);
    return p && isNum(p.lat) ? [p.lon, p.lat] : null;
  }
  const c = s.type === 'city' ? ui.data.ru.cityById.get(s.id) : ui.data.world.byIso.get(s.iso);
  return c ? [c.lon, c.lat] : null;
}

function buildPayload() {
  const { ru, world } = ui.data;
  const places = getState().places;
  const ruByRef = new Map(places.filter((p) => p.section === 'ru').map((p) => [p.ref, p]));
  const status = new Map();
  for (const p of places) {
    const code = p.section === 'ru' ? 'RU' : (p.kind === 'country' ? p.ref : p.country);
    if (!code) continue;
    if (p.status === 'visited') status.set(code, 'v');
    else if (!status.has(code)) status.set(code, 'w');
  }
  const trailPlaces = places
    .filter((p) => p.section === ui.section && p.status === 'visited' && isNum(p.lat))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.created - b.created);
  const sel = selectedCoords();
  return {
    ruCities: {
      type: 'FeatureCollection',
      features: ru.cities.map((c) => {
        const p = ruByRef.get(c.id);
        return point(c.lon, c.lat, { id: c.id, name: c.name, st: p ? (p.status === 'visited' ? 'v' : 'w') : '' });
      }),
    },
    countries: {
      type: 'FeatureCollection',
      features: world.countries.map((c) => ({ type: 'Feature', properties: { iso: c.iso, name: c.name, st: status.get(c.iso) || '' }, geometry: c.geometry })),
    },
    labels: {
      type: 'FeatureCollection',
      features: world.countries.filter((c) => status.has(c.iso)).map((c) => point(c.lon, c.lat, { name: c.name, st: status.get(c.iso) })),
    },
    points: {
      type: 'FeatureCollection',
      features: places.filter((p) => p.section === 'world' && p.kind !== 'country' && isNum(p.lat))
        .map((p) => point(p.lon, p.lat, { id: p.id, name: p.name, st: p.status === 'visited' ? 'v' : 'w' })),
    },
    trail: {
      type: 'FeatureCollection',
      features: ui.trail && trailPlaces.length > 1
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trailPlaces.map((p) => [p.lon, p.lat]) } }]
        : [],
    },
    selection: { type: 'FeatureCollection', features: sel ? [point(sel[0], sel[1], {})] : [] },
  };
}

function render() {
  if (!ui.data) return;
  const places = getState().places;
  $$('[data-section]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.section === ui.section)));
  $$('[data-status]').forEach((b) => {
    if (!b.closest('.card')) b.setAttribute('aria-selected', String(b.dataset.status === ui.status));
  });
  const sectionPlaces = places.filter((p) => p.section === ui.section);
  $('[data-count="visited"]').textContent = sectionPlaces.filter((p) => p.status === 'visited').length;
  $('[data-count="wish"]').textContent = sectionPlaces.filter((p) => p.status === 'wish').length;
  $('#stats').innerHTML = V.statsHtml(computeMetrics(), ui.section);
  $('#sortBtn').innerHTML = `${ICON.sort}${SORT_LABEL[ui.sort]}`;
  const items = visibleItems();
  $('#list').innerHTML = items.length
    ? V.listHtml(items, ui.sort === 'date' && ui.status === 'visited')
    : V.emptyHtml(ui.section, ui.status, ui.query);
  $('#randomBtn').hidden = ui.status !== 'wish' || items.length < 2;
  $('#trailBtn').setAttribute('aria-pressed', String(ui.trail));
  ui.map?.update(buildPayload());
}

function currentPlace() {
  return ui.selected?.type === 'place' ? findPlace(ui.selected.id) : null;
}

function renderCard() {
  const s = ui.selected;
  let html = '';
  if (s?.type === 'place') {
    const p = findPlace(s.id);
    if (p) html = V.placeCardHtml(p);
  } else if (s?.type === 'city') {
    const c = ui.data.ru.cityById.get(s.id);
    if (c) html = V.cityCardHtml(c, regionName(c));
  } else if (s?.type === 'country') {
    const c = ui.data.world.byIso.get(s.iso);
    if (c) html = V.countryCardHtml(c);
  }
  if (!html) ui.selected = null;
  $('#card').innerHTML = html;
  $('#card').hidden = !html;
}

function select(sel) {
  ui.selected = sel;
  renderCard();
  render();
}

function mapPadding() {
  if (isDesktop()) return { top: 60, bottom: 60, left: 60, right: ui.selected ? 420 : 60 };
  return { top: 110, bottom: sheetHeight(ui.sheet) + 40, left: 40, right: 40 };
}

function focusPlace(p) {
  if (!ui.map) return;
  if (p.kind === 'country') {
    const c = ui.data.world.byIso.get(p.ref);
    if (c && c.bbox[1][0] - c.bbox[0][0] < 150) return ui.map.fitBounds(c.bbox, mapPadding());
    return ui.map.flyTo(p.lon, p.lat, 3, mapPadding());
  }
  ui.map.flyTo(p.lon, p.lat, 7, mapPadding());
}

function openPlace(id) {
  const p = findPlace(id);
  if (!p) return;
  select({ type: 'place', id });
  focusPlace(p);
}

function fitSection() {
  if (!ui.map) return;
  ui.map.fitBounds(ui.section === 'ru' ? RU_BOUNDS : WORLD_BOUNDS, mapPadding());
}

function setSection(section) {
  ui.section = section;
  ui.selected = null;
  renderCard();
  ui.map?.setSection(section);
  render();
  fitSection();
}

function setStatus(status) {
  ui.status = status;
  render();
}

function pickRandom() {
  if (ui.status !== 'wish') setStatus('wish');
  const items = visibleItems();
  if (!items.length) return toast('Список желаний пуст');
  const p = items[Math.floor(Math.random() * items.length)];
  toast(`Куда поехать: ${p.name}`);
  openPlace(p.id);
}

function handlePick(pick) {
  if (!pick) return select(null);
  if (pick.kind === 'point') return select({ type: 'place', id: pick.id });
  if (pick.kind === 'ru') {
    const p = findByRef('ru', pick.id);
    return select(p ? { type: 'place', id: p.id } : { type: 'city', id: pick.id });
  }
  const p = findByRef('world', pick.iso);
  return select(p ? { type: 'place', id: p.id } : { type: 'country', iso: pick.iso });
}

function addCity(c, status) {
  return findByRef('ru', c.id) || addPlace({
    section: 'ru', status, kind: 'city', name: c.name, sub: regionName(c), country: 'RU',
    region: ui.data.ru.regions[c.r]?.id || '', ref: c.id, lat: c.lat, lon: c.lon,
  });
}

function addCountry(c, status) {
  return findByRef('world', c.iso) || addPlace({
    section: 'world', status, kind: 'country', name: c.name, sub: c.continent, country: c.iso, ref: c.iso, lat: c.lat, lon: c.lon,
  });
}

function addOnline(r, status) {
  return findByRef('world', r.ref) || addPlace({
    section: 'world', status, kind: 'place', name: r.name, sub: r.sub, country: r.cc, ref: r.ref, lat: r.lat, lon: r.lon,
  });
}

function addedAndOpen(place) {
  closeModal();
  toast(`Добавлено: ${place.name}`);
  openPlace(place.id);
}

function openAdd() {
  ui.addStatus = ui.status;
  ui.online = [];
  ui.onlineFor = '';
  ui.onlineState = 'idle';
  openModal('Добавить место', V.addModalHtml(ui.section, ui.addStatus));
  renderAddResults();
}

function renderAddResults() {
  const box = $('#addResults');
  if (!box) return;
  const q = ($('#addSearch')?.value || '').trim();
  if (ui.section === 'ru') {
    const found = searchRu(q);
    box.innerHTML = found.length
      ? found.map((c) => V.resultCityHtml(c, regionName(c), Boolean(findByRef('ru', c.id)))).join('')
      : V.noticeHtml(`Ничего не нашлось по запросу «${q}»`);
    return;
  }
  if (!q) {
    box.innerHTML = V.noticeHtml('Начни вводить название страны или города');
    return;
  }
  const countries = searchCountries(q);
  let html = '';
  if (countries.length) {
    html += V.resultsGroup('Страны', countries.map((c) => V.resultCountryHtml(c, Boolean(findByRef('world', c.iso)))).join(''));
  }
  if (q.length >= 2) {
    if (ui.onlineState === 'loading') html += V.noticeHtml('Ищу города и места…');
    else if (ui.onlineState === 'error') html += V.noticeHtml('Нет связи с поиском городов. Проверь интернет.');
    else if (ui.onlineFor === q && ui.online.length) {
      html += V.resultsGroup('Города и места', ui.online.map((r, i) => V.resultOnlineHtml(r, i, Boolean(findByRef('world', r.ref)))).join(''));
    }
  }
  box.innerHTML = html || V.noticeHtml(`Ничего не нашлось по запросу «${q}»`);
}

const runOnlineSearch = debounce(async () => {
  const q = ($('#addSearch')?.value || '').trim();
  if (ui.section !== 'world' || q.length < 2) {
    ui.online = [];
    ui.onlineState = 'idle';
    return renderAddResults();
  }
  ui.onlineState = 'loading';
  renderAddResults();
  try {
    ui.online = await searchOnline(q);
    ui.onlineState = 'done';
  } catch {
    ui.online = [];
    ui.onlineState = 'error';
  }
  ui.onlineFor = q;
  renderAddResults();
}, 450);

function handlePickResult(el) {
  const kind = el.dataset.pick;
  if (kind === 'city') {
    const c = ui.data.ru.cityById.get(el.dataset.ref);
    if (c) addedAndOpen(addCity(c, ui.addStatus));
  } else if (kind === 'country') {
    const c = ui.data.world.byIso.get(el.dataset.iso);
    if (c) addedAndOpen(addCountry(c, ui.addStatus));
  } else if (kind === 'online') {
    const r = ui.online[Number(el.dataset.index)];
    if (r) addedAndOpen(addOnline(r, ui.addStatus));
  }
}

function addFromCard(el) {
  const status = el.dataset.cstatus;
  let place = null;
  if (el.dataset.action === 'add-city') {
    const c = ui.data.ru.cityById.get(el.dataset.ref);
    if (c) place = addCity(c, status);
  } else {
    const c = ui.data.world.byIso.get(el.dataset.iso);
    if (c) place = addCountry(c, status);
  }
  if (place) {
    toast(`Добавлено: ${place.name}`);
    select({ type: 'place', id: place.id });
  }
}

function setPlaceStatus(status) {
  const p = currentPlace();
  if (!p) return;
  updatePlace(p.id, { status });
  renderCard();
}

function setRating(value) {
  const p = currentPlace();
  if (!p) return;
  updatePlace(p.id, { rating: p.rating === value ? 0 : value });
  renderCard();
}

function refreshSights() {
  const p = currentPlace();
  if (!p) return;
  $('#sights').innerHTML = V.sightsHtml(p);
  $('#sightCount').textContent = `${p.sights.filter((s) => s.done).length}/${p.sights.length}`;
}

function toggleSight(sid) {
  const p = currentPlace();
  if (!p) return;
  updatePlace(p.id, { sights: p.sights.map((s) => (s.id === sid ? { ...s, done: !s.done } : s)) });
  refreshSights();
}

function removeSight(sid) {
  const p = currentPlace();
  if (!p) return;
  updatePlace(p.id, { sights: p.sights.filter((s) => s.id !== sid) });
  refreshSights();
}

const saveNote = debounce((id, value) => updatePlace(id, { note: value }), 350);

function openSettings() {
  openModal('Настройки', V.settingsHtml(getState().prefs.theme, APP_VERSION));
}

function setThemeValue(value) {
  setPref('theme', value);
  applyTheme();
  openSettings();
}

async function exportData() {
  const name = `sledy-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([exportJSON()], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Следы' });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Файл сохранён');
}

async function importFromFile(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const result = importJSON(await file.text());
    toast(`Импорт: добавлено ${result.added}, обновлено ${result.updated}`);
  } catch (err) {
    toast(err.message || 'Не удалось прочитать файл');
  }
}

function checkUpdate() {
  ui.swReg?.update().then(
    () => toast('Проверка выполнена'),
    () => toast('Нет связи с сервером'),
  );
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloading) {
      reloading = true;
      location.reload();
    }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      ui.swReg = reg;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) reg.update().catch(() => {});
      });
    })
    .catch((err) => console.warn('Офлайн-режим недоступен', err));
}

const ACTIONS = {
  settings: () => openSettings(),
  add: () => openAdd(),
  'close-modal': () => closeModal(),
  'close-card': () => select(null),
  open: (el) => openPlace(el.dataset.id),
  sort: () => {
    ui.sort = SORT_NEXT[ui.sort];
    render();
  },
  random: () => pickRandom(),
  'toggle-trail': () => {
    ui.trail = !ui.trail;
    setPref('trail', ui.trail);
    render();
  },
  fit: () => fitSection(),
  'add-city': (el) => addFromCard(el),
  'add-country': (el) => addFromCard(el),
  remove: () => {
    const p = currentPlace();
    if (!p) return;
    removePlace(p.id);
    select(null);
    toast('Удалено');
  },
  'set-rating': (el) => setRating(Number(el.dataset.value)),
  'toggle-sight': (el) => toggleSight(el.dataset.sid),
  'remove-sight': (el) => removeSight(el.dataset.sid),
  export: () => exportData(),
  import: () => $('#importFile').click(),
  reset: () => {
    if (!confirm('Очистить список мест? Это нельзя отменить.')) return;
    resetPlaces();
    select(null);
    toast('Список очищен');
  },
  'check-update': () => checkUpdate(),
};

function onClick(event) {
  const el = event.target.closest('[data-action],[data-section],[data-status],[data-add-status],[data-pick],[data-theme-value]');
  if (!el) return;
  if (el.dataset.section) return setSection(el.dataset.section);
  if (el.dataset.status) return el.closest('.card') ? setPlaceStatus(el.dataset.status) : setStatus(el.dataset.status);
  if (el.dataset.addStatus) {
    ui.addStatus = el.dataset.addStatus;
    $$('[data-add-status]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.addStatus === ui.addStatus)));
    return;
  }
  if (el.dataset.pick) return handlePickResult(el);
  if (el.dataset.themeValue) return setThemeValue(el.dataset.themeValue);
  ACTIONS[el.dataset.action]?.(el);
}

function onInput(event) {
  const t = event.target;
  if (t.id === 'addSearch') {
    renderAddResults();
    runOnlineSearch();
    return;
  }
  if (t.dataset.field === 'note') {
    const p = currentPlace();
    if (p) saveNote(p.id, t.value);
  }
}

function onChange(event) {
  const t = event.target;
  if (t.id === 'importFile') return importFromFile(t);
  if (t.dataset.field === 'date') {
    const p = currentPlace();
    if (p) updatePlace(p.id, { date: t.value });
  }
}

function onSubmit(event) {
  if (!event.target.matches('form[data-form="sight"]')) return;
  event.preventDefault();
  const p = currentPlace();
  const input = event.target.querySelector('input[name="text"]');
  const text = input.value.trim();
  if (!p || !text) return;
  updatePlace(p.id, { sights: [...p.sights, { id: uid(), text, done: false }] });
  input.value = '';
  refreshSights();
}

function bindSheet() {
  const grab = $('#sheetGrab');
  const panel = $('#panel');
  let drag = null;
  grab.addEventListener('pointerdown', (e) => {
    if (isDesktop()) return;
    drag = { y: e.clientY, h: panel.getBoundingClientRect().height, moved: false };
    panel.classList.add('is-dragging');
    grab.setPointerCapture(e.pointerId);
  });
  grab.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = drag.y - e.clientY;
    if (Math.abs(dy) > 4) drag.moved = true;
    const h = Math.min(sheetHeight('full'), Math.max(sheetHeight('peek'), drag.h + dy));
    document.documentElement.style.setProperty('--sheet-h', `${h}px`);
  });
  const end = () => {
    if (!drag) return;
    const tapped = !drag.moved;
    const h = panel.getBoundingClientRect().height;
    panel.classList.remove('is-dragging');
    drag = null;
    if (tapped) return setSheet(ui.sheet === 'peek' ? 'half' : 'peek');
    setSheet(SHEET_ORDER.reduce((best, s) => (Math.abs(sheetHeight(s) - h) < Math.abs(sheetHeight(best) - h) ? s : best)));
  };
  grab.addEventListener('pointerup', end);
  grab.addEventListener('pointercancel', end);
}

function bindEvents() {
  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#modal').hidden) closeModal();
    else if (ui.selected) select(null);
  });
  $('#search').addEventListener('input', (e) => {
    ui.query = e.target.value;
    render();
  });
  window.addEventListener('resize', debounce(() => {
    ui.map?.resize();
    setSheet(ui.sheet);
  }, 150));
  darkMode.addEventListener('change', applyTheme);
}

async function init() {
  $$('[data-icon]').forEach((el) => {
    el.innerHTML = ICON[el.dataset.icon] || '';
  });
  ui.trail = getState().prefs.trail !== false;
  setSheet('peek');
  bindEvents();
  bindSheet();
  applyTheme();
  registerServiceWorker();
  ui.data = await loadData();
  subscribe(render);
  ui.map = await createMap({ container: $('#map'), theme: resolvedTheme(), onPick: handlePick });
  ui.map.setSection(ui.section);
  fitSection();
  render();
}

init().catch((err) => {
  console.error(err);
  toast('Не удалось загрузить данные. Обнови страницу.');
});
