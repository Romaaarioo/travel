import { ICON } from './icons.js';
import { esc, fmtDate, fmtNum, fmtYear, flag, plural } from './util.js';

const closeBtn = `<button type="button" class="icon-btn" data-action="close-card" aria-label="Закрыть">${ICON.close}</button>`;

function itemHtml(p) {
  const sub = [p.sub, p.status === 'visited' && p.date ? fmtYear(p.date) : ''].filter(Boolean).join(' · ');
  const stars = p.status === 'visited' && p.rating ? `<span class="item__stars">${'★'.repeat(p.rating)}</span>` : '';
  const done = p.sights.filter((s) => s.done).length;
  const sights = p.sights.length ? `<span>${done}/${p.sights.length}</span>` : '';
  return `<button type="button" class="item" role="listitem" data-action="open" data-id="${esc(p.id)}">
    <span class="item__dot item__dot--${p.status === 'visited' ? 'v' : 'w'}"></span>
    <span class="item__main"><span class="item__name">${esc(p.name)}</span><span class="item__sub">${esc(sub)}</span></span>
    <span class="item__side">${stars}${sights}</span>
  </button>`;
}

export function listHtml(items, group) {
  if (!group) return items.map(itemHtml).join('');
  let html = '';
  let current = null;
  for (const p of items) {
    const year = p.date ? p.date.slice(0, 4) : 'Без даты';
    if (year !== current) {
      html += `<p class="list__group">${year}</p>`;
      current = year;
    }
    html += itemHtml(p);
  }
  return html;
}

const EMPTY_TEXT = {
  'ru-visited': ['Ещё ни одного города', 'Нажми «+» и найди город или выбери точку на карте.'],
  'ru-wish': ['Список желаний пуст', 'Отметь города, куда хочешь поехать.'],
  'world-visited': ['Ещё ни одной страны', 'Добавь страну или любой город мира.'],
  'world-wish': ['Мечты о поездках', 'Добавь страну или город, куда хочешь попасть.'],
};

export function emptyHtml(section, status, query) {
  if (query) {
    return `<div class="empty"><div class="empty__icon">${ICON.search}</div><p class="empty__title">Ничего не найдено</p><p class="empty__text">Попробуй другой запрос</p></div>`;
  }
  const [title, text] = EMPTY_TEXT[`${section}-${status}`];
  return `<div class="empty"><div class="empty__icon">${ICON.route}</div><p class="empty__title">${title}</p><p class="empty__text">${text}</p></div>`;
}

export function statsHtml(m, section) {
  if (section === 'ru') {
    const pct = m.ruTotal ? (m.ruVisited / m.ruTotal) * 100 : 0;
    const width = `${pct.toFixed(2)}%`;
    return `
      <div class="stats__hero">
        <p class="stats__label">Города России, где был</p>
        <div class="stats__big"><span class="stats__num">${fmtNum(m.ruVisited)}</span><span class="stats__of">из ${fmtNum(m.ruTotal)}</span></div>
        <div class="progress"><span class="progress__bar" style="width:${width}"></span></div>
        <div class="stats__grid">
          <div class="mini"><div class="mini__v">${m.ruRegions}</div><div class="mini__l">${plural(m.ruRegions, ['региона', 'региона', 'регионов'])} из ${m.ruRegionsTotal}</div></div>
          <div class="mini"><div class="mini__v">${m.ruWish}</div><div class="mini__l">в планах</div></div>
          <div class="mini"><div class="mini__v">${pct.toFixed(1)}%</div><div class="mini__l">от всех городов</div></div>
        </div>
      </div>
      <div class="stats__compact">
        <p class="stats__line">Был в ${fmtNum(m.ruVisited)} из ${fmtNum(m.ruTotal)} городов · ${m.ruRegions} рег.</p>
        <div class="progress"><span class="progress__bar" style="width:${width}"></span></div>
      </div>`;
  }
  const pct = m.worldTotal ? (m.worldCountries / m.worldTotal) * 100 : 0;
  const width = `${pct.toFixed(2)}%`;
  return `
    <div class="stats__hero">
      <p class="stats__label">Страны мира, где был</p>
      <div class="stats__big"><span class="stats__num">${m.worldCountries}</span><span class="stats__of">из ${m.worldTotal}</span></div>
      <div class="progress"><span class="progress__bar" style="width:${width}"></span></div>
      <div class="stats__grid">
        <div class="mini"><div class="mini__v">${m.continents}</div><div class="mini__l">из 6 континентов</div></div>
        <div class="mini"><div class="mini__v">${m.worldCities}</div><div class="mini__l">городов и мест</div></div>
        <div class="mini"><div class="mini__v">${m.worldWish}</div><div class="mini__l">в планах</div></div>
      </div>
    </div>
    <div class="stats__compact">
      <p class="stats__line">Был в ${m.worldCountries} из ${m.worldTotal} стран · ${m.continents} из 6 континентов</p>
      <div class="progress"><span class="progress__bar" style="width:${width}"></span></div>
    </div>`;
}

function starsHtml(value) {
  return [1, 2, 3, 4, 5].map((n) => `<button type="button" class="star${n <= value ? ' is-on' : ''}" data-action="set-rating" data-value="${n}" aria-label="Оценка ${n}">${ICON.star}</button>`).join('');
}

export function sightsHtml(p) {
  if (!p.sights.length) return '<li class="hint" style="margin:0">Пока пусто. Добавь первое место ниже.</li>';
  return p.sights.map((s) => `
    <li class="sight" data-done="${s.done}">
      <button type="button" class="check" role="checkbox" aria-checked="${s.done}" data-action="toggle-sight" data-sid="${esc(s.id)}">${s.done ? ICON.check : ''}</button>
      <span class="sight__text">${esc(s.text)}</span>
      <button type="button" class="sight__del" data-action="remove-sight" data-sid="${esc(s.id)}" aria-label="Удалить">${ICON.close}</button>
    </li>`).join('');
}

function linksHtml(name, sub, section) {
  const query = encodeURIComponent([name, sub].filter(Boolean).join(', '));
  const yandex = section === 'ru' ? `<a class="link" href="https://yandex.ru/maps/?text=${query}" target="_blank" rel="noopener">Яндекс Карты ${ICON.external}</a>` : '';
  return `<div class="card__section links">${yandex}<a class="link" href="https://www.google.com/maps/search/?api=1&query=${query}" target="_blank" rel="noopener">Google Maps ${ICON.external}</a></div>`;
}

export function placeCardHtml(p) {
  const visited = p.status === 'visited';
  const done = p.sights.filter((s) => s.done).length;
  return `
    <div class="card__head">
      <div><h2 class="card__title">${esc(p.name)}</h2><p class="card__sub">${esc(p.sub)}</p></div>
      ${closeBtn}
    </div>
    <div class="card__section">
      <div class="seg seg--status" role="tablist" aria-label="Статус">
        <button type="button" role="tab" data-status="visited" aria-selected="${visited}">Был</button>
        <button type="button" role="tab" data-status="wish" aria-selected="${!visited}">Хочу побывать</button>
      </div>
    </div>
    <div class="card__section">
      <p class="label">${visited ? 'Когда был' : 'Когда планирую'}</p>
      <input type="date" class="field" data-field="date" value="${esc(p.date)}">
    </div>
    ${visited ? `<div class="card__section"><p class="label">Оценка</p><div class="stars">${starsHtml(p.rating)}</div></div>` : ''}
    <div class="card__section">
      <p class="label">Заметки</p>
      <textarea class="field" data-field="note" rows="3" placeholder="Впечатления, что важно не пропустить">${esc(p.note)}</textarea>
    </div>
    <div class="card__section">
      <p class="label">Что посмотреть <span class="count" id="sightCount">${done}/${p.sights.length}</span></p>
      <ul class="sights" id="sights">${sightsHtml(p)}</ul>
      <form class="add-sight" data-form="sight">
        <input class="field" name="text" placeholder="Например, Кремль" autocomplete="off" enterkeyhint="done">
        <button type="submit" class="btn btn--ghost btn--sm">Добавить</button>
      </form>
    </div>
    ${linksHtml(p.name, p.sub, p.section)}
    <div class="card__foot">
      <button type="button" class="btn btn--danger btn--sm" data-action="remove">${ICON.trash} Удалить</button>
      <button type="button" class="btn btn--primary btn--sm" data-action="close-card">Готово</button>
    </div>`;
}

export function cityCardHtml(c, regionName) {
  const pop = c.pop ? ` · ${fmtNum(c.pop)} чел.` : '';
  return `
    <div class="card__head">
      <div><h2 class="card__title">${esc(c.name)}</h2><p class="card__sub">${esc(regionName)}${pop}</p></div>
      ${closeBtn}
    </div>
    <div class="card__section">
      <p class="label">Добавить в список</p>
      <div class="card__row">
        <button type="button" class="btn btn--primary" data-action="add-city" data-ref="${esc(c.id)}" data-cstatus="visited">Был</button>
        <button type="button" class="btn btn--ghost" data-action="add-city" data-ref="${esc(c.id)}" data-cstatus="wish">Хочу побывать</button>
      </div>
    </div>
    ${linksHtml(c.name, regionName, 'ru')}`;
}

export function countryCardHtml(c) {
  return `
    <div class="card__head">
      <div><h2 class="card__title">${flag(c.iso)} ${esc(c.name)}</h2><p class="card__sub">${esc(c.continent)}</p></div>
      ${closeBtn}
    </div>
    <div class="card__section">
      <p class="label">Добавить в список</p>
      <div class="card__row">
        <button type="button" class="btn btn--primary" data-action="add-country" data-iso="${esc(c.iso)}" data-cstatus="visited">Был</button>
        <button type="button" class="btn btn--ghost" data-action="add-country" data-iso="${esc(c.iso)}" data-cstatus="wish">Хочу побывать</button>
      </div>
    </div>
    ${linksHtml(c.name, '', 'world')}`;
}

export function addModalHtml(section, status) {
  const placeholder = section === 'ru' ? 'Город России' : 'Страна или город';
  const hint = section === 'ru'
    ? 'Список городов России из открытых данных Викиданных.'
    : 'Страны ищутся офлайн. Города и места — через OpenStreetMap, нужен интернет.';
  return `
    <div class="seg" role="tablist" aria-label="Статус">
      <button type="button" role="tab" data-add-status="visited" aria-selected="${status === 'visited'}">Был</button>
      <button type="button" role="tab" data-add-status="wish" aria-selected="${status === 'wish'}">Хочу побывать</button>
    </div>
    <label class="search" style="margin-top:12px">
      <span class="search__icon">${ICON.search}</span>
      <input type="search" id="addSearch" placeholder="${placeholder}" autocomplete="off" enterkeyhint="search">
    </label>
    <div class="results" id="addResults"></div>
    <p class="hint">${hint}</p>`;
}

export function resultCityHtml(c, regionName, added) {
  return `<button type="button" class="result" data-pick="city" data-ref="${esc(c.id)}"${added ? ' disabled' : ''}>
    <span class="result__main"><span class="result__name">${esc(c.name)}</span><span class="result__sub">${esc(regionName)}</span></span>
    ${added ? '<span class="result__badge">в списке</span>' : `<span class="result__plus">${ICON.plus}</span>`}
  </button>`;
}

export function resultCountryHtml(c, added) {
  return `<button type="button" class="result" data-pick="country" data-iso="${esc(c.iso)}"${added ? ' disabled' : ''}>
    <span class="result__flag">${flag(c.iso)}</span>
    <span class="result__main"><span class="result__name">${esc(c.name)}</span><span class="result__sub">${esc(c.continent)}</span></span>
    ${added ? '<span class="result__badge">в списке</span>' : `<span class="result__plus">${ICON.plus}</span>`}
  </button>`;
}

export function resultOnlineHtml(item, index, added) {
  return `<button type="button" class="result" data-pick="online" data-index="${index}"${added ? ' disabled' : ''}>
    <span class="result__flag">${flag(item.cc)}</span>
    <span class="result__main"><span class="result__name">${esc(item.name)}</span><span class="result__sub">${esc(item.sub)}</span></span>
    ${added ? '<span class="result__badge">в списке</span>' : `<span class="result__plus">${ICON.plus}</span>`}
  </button>`;
}

export function resultsGroup(title, html) {
  return `<p class="results__group">${title}</p>${html}`;
}

export function noticeHtml(text) {
  return `<p class="hint">${esc(text)}</p>`;
}

export function settingsHtml(theme, version) {
  const opt = (value, label) => `<button type="button" role="radio" aria-checked="${theme === value}" data-theme-value="${value}">${label}</button>`;
  return `
    <div class="setting">
      <p class="setting__title">Тема</p>
      <div class="seg" role="radiogroup" aria-label="Тема">${opt('system', 'Системная')}${opt('light', 'Светлая')}${opt('dark', 'Тёмная')}</div>
    </div>
    <div class="setting">
      <p class="setting__title">Данные</p>
      <p class="setting__hint">Список хранится в этом браузере. Чтобы перенести его на iPhone или на ПК, сделай экспорт и импорт файла.</p>
      <div class="btn-row">
        <button type="button" class="btn btn--ghost" data-action="export">${ICON.download} Экспорт</button>
        <button type="button" class="btn btn--ghost" data-action="import">${ICON.upload} Импорт</button>
      </div>
      <button type="button" class="btn btn--danger btn--block" data-action="reset">Очистить список</button>
    </div>
    <div class="setting">
      <p class="setting__title">На iPhone</p>
      <p class="setting__hint">Открой сайт в Safari, нажми «Поделиться» и выбери «На экран Домой». Приложение будет открываться без адресной строки.</p>
    </div>
    <div class="setting">
      <p class="setting__title">Обновления</p>
      <p class="setting__hint">Приложение проверяет обновления при каждом открытии, если есть интернет.</p>
      <button type="button" class="btn btn--ghost btn--block" data-action="check-update">${ICON.refresh} Проверить сейчас</button>
    </div>
    <p class="version">Следы · версия ${esc(version)}</p>`;
}

export { fmtDate };
