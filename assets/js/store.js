import { uid } from './util.js';

const KEY = 'sledy.v1';
const listeners = new Set();

const emptyState = () => ({ version: 1, places: [], prefs: { theme: 'system', trail: true } });

const isPlace = (p) => p && typeof p.id === 'string' && typeof p.name === 'string'
  && (p.section === 'ru' || p.section === 'world') && (p.status === 'visited' || p.status === 'wish');

function normalize(data) {
  const base = emptyState();
  const places = Array.isArray(data?.places)
    ? data.places.filter(isPlace).map((p) => ({ rating: 0, note: '', date: '', sights: [], ...p }))
    : [];
  return { ...base, ...(data || {}), places, prefs: { ...base.prefs, ...(data?.prefs || {}) } };
}

let state;
try {
  state = normalize(JSON.parse(localStorage.getItem(KEY) || 'null'));
} catch {
  state = emptyState();
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Не удалось сохранить данные', err);
  }
  listeners.forEach((fn) => fn(state));
}

export const getState = () => state;
export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const findPlace = (id) => state.places.find((p) => p.id === id) || null;
export const findByRef = (section, ref) => state.places.find((p) => p.section === section && p.ref === ref) || null;

export function addPlace(input) {
  const now = Date.now();
  const place = {
    kind: 'city', name: '', sub: '', country: '', region: '', ref: '', lat: null, lon: null,
    date: '', rating: 0, note: '', sights: [],
    ...input,
    id: uid(),
    created: now,
    updated: now,
  };
  state = { ...state, places: [...state.places, place] };
  save();
  return place;
}

export function updatePlace(id, patch) {
  state = {
    ...state,
    places: state.places.map((p) => (p.id === id ? { ...p, ...patch, updated: Date.now() } : p)),
  };
  save();
}

export function removePlace(id) {
  state = { ...state, places: state.places.filter((p) => p.id !== id) };
  save();
}

export function setPref(key, value) {
  state = { ...state, prefs: { ...state.prefs, [key]: value } };
  save();
}

export function resetPlaces() {
  state = { ...state, places: [] };
  save();
}

export function exportJSON() {
  return JSON.stringify({ app: 'sledy', version: 1, exported: new Date().toISOString(), places: state.places }, null, 2);
}

export function importJSON(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data?.places)) throw new Error('Это не файл «Следов»');
  const incoming = normalize({ places: data.places }).places;
  const map = new Map(state.places.map((p) => [p.id, p]));
  let added = 0;
  let updated = 0;
  for (const p of incoming) {
    const current = map.get(p.id);
    if (!current) {
      map.set(p.id, p);
      added++;
    } else if ((p.updated || 0) > (current.updated || 0)) {
      map.set(p.id, p);
      updated++;
    }
  }
  state = { ...state, places: [...map.values()] };
  save();
  return { added, updated };
}
