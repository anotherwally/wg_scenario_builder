// Field Orders: a static app for Bolt Action / Konflikt '47 battle scenarios.
// There's no build step. Everything renders from data/*.json into #view.

import { loadState, saveState, newGame, THEMES } from './state.js';
import { esc, inlineText, richText } from './text.js';
import { renderMap } from './diagram.js';

const els = {
  view: document.getElementById('view'),
  systemSwitch: document.getElementById('system-switch'),
  notice: document.getElementById('notice'),
  toast: document.getElementById('toast'),
  tabs: [...document.querySelectorAll('.tabbar [data-view]')],
  themeColor: document.querySelector('meta[name="theme-color"]'),
  menuBtn: document.getElementById('menu-btn'),
  drawer: document.getElementById('drawer'),
  scrim: document.getElementById('scrim'),
  menuList: document.getElementById('drawer-list'),
};

const app = {
  systems: [],
  downloads: [], // PDFs offered in the burger menu, from data/systems.json
  menuHtml: '', // what the menu list currently shows
  cache: new Map(),
  data: null,
  state: loadState(),
  rolls: {}, // last die result per category (only for this visit)
  open: new Set(), // open <details> keys, kept across re-renders
};

const VIEWS = ['scenario', 'battle', 'rules'];
const icon = (name, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

init();

/* ------------------------------------------------------------------ */
/* Boot & data                                                         */
/* ------------------------------------------------------------------ */

async function init() {
  applyTheme();
  bindEvents();
  try {
    const index = await fetchJSON('data/systems.json');
    app.systems = index.systems ?? [];
    if (!app.systems.length) throw new Error('data/systems.json lists no game systems.');
    app.downloads = Array.isArray(index.downloads) ? index.downloads : [];
    if (!VIEWS.includes(app.state.view)) app.state.view = 'scenario';
    await switchSystem(app.state.system);
  } catch (err) {
    console.error(err);
    showFatal(err);
  }
  registerServiceWorker();
}

async function fetchJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Couldn't load ${url} (HTTP ${res.status}).`);
  return res.json();
}

function systemEntry(id) { return app.systems.find((s) => s.id === id) ?? app.systems[0]; }

// A system's scenario sets (the optional "sets" list in data/systems.json). A system
// without one has a single implied set: its own data file.
function setsOf(entry) {
  return Array.isArray(entry.sets) && entry.sets.length
    ? entry.sets
    : [{ id: 'default', name: entry.name, file: entry.file }];
}

// The set chosen for a system (default: the current one), or its first set.
function activeSet(entry = systemEntry(app.state.system)) {
  const sets = setsOf(entry);
  return sets.find((s) => s.id === app.state.sets[entry.id]) ?? sets[0];
}

// A system's table sizes (the optional "tables" list in data/systems.json). Without
// one, the data file's own "table" is the only size.
function tablesOf(entry) {
  if (Array.isArray(entry.tables) && entry.tables.length) return entry.tables;
  const t = app.data?.table ?? {};
  return [{ id: 'default', width: t.width ?? 72, height: t.height ?? 48, label: t.label }];
}

// The table size chosen for a system, or its first (standard) one. "label" is the
// map caption, e.g. "4' × 4' table".
function activeTable(entry = systemEntry(app.state.system)) {
  const tables = tablesOf(entry);
  const t = tables.find((x) => x.id === app.state.tables[entry.id]) ?? tables[0];
  return { ...t, label: t.label ?? (t.name ? `${t.name} table` : ''), standard: t === tables[0] };
}

// How rule text is shown on the chosen table: distances are scaled on a half-scale table.
function textOpts() { return { scale: activeTable().scale ?? 1 }; }

// An option or rule card as it reads on the chosen table. Its "sizes" entry for that
// table id (e.g. "3x3"), if any, replaces the matching fields, and its "replace" list
// of [from, to] pairs swaps wording in the summary and full text, so one changed
// sentence doesn't need a copy of the whole text.
function forTable(item) {
  const over = item?.sizes?.[activeTable().id];
  if (!over) return item;
  const { replace, ...fields } = over;
  const out = { ...item, ...fields };
  if (Array.isArray(replace) && replace.length) {
    const swap = (text) => replace.reduce((t, [from, to]) => t.split(from).join(to), String(text ?? ''));
    if (out.summary) out.summary = swap(out.summary);
    if (Array.isArray(out.full)) out.full = out.full.map(swap);
    else if (out.full) out.full = swap(out.full);
  }
  return out;
}

// Loads a game system and one of its scenario sets (default: the saved choice).
// The choice is only remembered once that set's data has loaded.
async function switchSystem(id, setId) {
  const entry = systemEntry(id);
  const sets = setsOf(entry);
  const set = sets.find((s) => s.id === (setId ?? app.state.sets[entry.id])) ?? sets[0];
  if (!app.cache.has(set.file)) app.cache.set(set.file, await fetchJSON(set.file));
  app.data = app.cache.get(set.file);
  app.state.system = entry.id;
  app.state.sets[entry.id] = set.id;
  app.rolls = {};
  cleanPicks();
  document.documentElement.dataset.system = entry.id;
  save();
  render();
  syncThemeColor();
}

// Drop saved picks that no longer exist in the data file.
function cleanPicks() {
  const picks = currentPicks();
  for (const [catId, optId] of Object.entries(picks)) {
    if (!category(catId)?.options.some((o) => o.id === optId)) delete picks[catId];
  }
}

function showFatal(err) {
  const local = location.protocol === 'file:';
  els.view.innerHTML = `<article class="card">
    <h2>Couldn't load the scenario data</h2>
    <p>${esc(err.message)}</p>
    ${local ? '<p>Browsers block loading data files from <code>file://</code> pages. Start a local web server instead (see README.md).</p>' : ''}
  </article>`;
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered:', e));
  }
}

/* ------------------------------------------------------------------ */
/* State helpers                                                       */
/* ------------------------------------------------------------------ */

function save() { saveState(app.state); }

// Keyed by the loaded data file's id, so each scenario set remembers its own picks.
function currentPicks() {
  const picks = app.state.picks;
  return (picks[app.data.id] ??= {});
}

function category(id) { return app.data?.categories.find((c) => c.id === id); }

function picked(catId) {
  const id = currentPicks()[catId];
  return forTable(category(catId)?.options.find((o) => o.id === id)) ?? null;
}

function pickedOptions() {
  return app.data.categories.map((c) => picked(c.id)).filter(Boolean);
}

function playerNames() { return app.state.game.players.map((p) => p.name); }

function turnLimits() {
  const base = app.data.game?.turns ?? 6;
  const ext = app.data.game?.extraTurn ?? null;
  return { base, ext, max: base + (ext ? ext.turns ?? 1 : 0) };
}

// Settings that live on the chosen victory conditions (or any picked option).
function pickedSetting(key, fallback) {
  const found = pickedOptions().find((o) => o[key] !== undefined);
  return found ? found[key] : fallback;
}
const winMargin = () => pickedSetting('winMargin', 1);
const scoreUnit = () => pickedSetting('scoreUnit', 'VP');
const killVP = () => pickedSetting('killVP', 0); // VP each kill is worth (Seek and Destroy: 1)
// Kills it takes to earn that VP: 1 normally, 2 in Tick-tack-toe (1 VP per 2 kills, rounded down).
const killsPerVP = () => Math.max(1, pickedSetting('killsPerVP', 1));
// True for scenarios only won by a game-ending event (Top Secret): without one it's a draw,
// whatever the score counter says.
const drawUnlessEnded = () => pickedSetting('drawUnlessEnded', false);

// The optional kills tie-breaker, unless the chosen scenario turns it off
// (Seek and Destroy already scores kills, so a tie-break would just repeat it).
function tiebreakRule() {
  const tb = app.data.game?.tiebreak;
  return tb && pickedSetting('tiebreak', true) !== false ? tb : null;
}

// The picked option in another category that rules this option out (via "excludes"), if any.
function blockedBy(opt, catId) {
  for (const c of app.data.categories) {
    if (c.id === catId) continue;
    const other = picked(c.id);
    if (other?.excludes?.includes(opt.id)) return other;
  }
  return null;
}

// A category is rolled on a die unless its data says "rollable": false (pick only).
const rollable = (c) => c.rollable !== false;

// "Bolt Action · Third Edition", plus the chosen scenario set when the system has several,
// and the table size when it isn't the standard one.
function eyebrowText() {
  const entry = systemEntry(app.state.system);
  const set = setsOf(entry).length > 1 ? activeSet(entry).name : '';
  const table = activeTable(entry);
  // No-break spaces keep "4' × 4'" on one line when the eyebrow wraps.
  const size = table.standard ? '' : String(table.name ?? '').replace(/ /g, ' ');
  return [app.data.name, app.data.edition, set, size].filter(Boolean).join(' · ');
}

function pageRef(item) {
  return item?.page ? `<span class="page">p. ${esc(item.page)}</span>` : '';
}

function rollDie(sides) {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] % sides) + 1;
}

function rollLabel(roll) {
  if (!Array.isArray(roll) || !roll.length) return '';
  const sorted = [...roll].sort((a, b) => a - b);
  const contiguous = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  if (sorted.length === 1) return String(sorted[0]);
  return contiguous ? `${sorted[0]}–${sorted.at(-1)}` : sorted.join(',');
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function render() {
  if (!app.data) return;
  renderSystemSwitch();
  renderNotice();
  renderTabs();
  renderMenu();
  const v = app.state.view;
  els.view.innerHTML = v === 'battle' ? battleView() : v === 'rules' ? rulesView() : scenarioView();
}

function renderSystemSwitch() {
  els.systemSwitch.innerHTML = app.systems.map((s) => `
    <button type="button" data-action="system" data-id="${esc(s.id)}" aria-pressed="${s.id === app.state.system}">
      <span class="long">${esc(s.name)}</span><span class="short">${esc(s.shortName ?? s.name)}</span>
    </button>`).join('');
}

function renderNotice() {
  const d = app.data;
  const show = d.status !== 'verified' && d.statusNote && !app.state.dismissed[d.id];
  els.notice.hidden = !show;
  els.notice.innerHTML = show
    ? `<div class="notice-inner">${icon('info')}<p>${esc(d.statusNote)}</p>
         <button type="button" class="icon-btn" data-action="dismiss-notice" aria-label="Dismiss notice">${icon('close')}</button></div>`
    : '';
}

function renderTabs() {
  for (const t of els.tabs) {
    if (t.dataset.view === app.state.view) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  }
}

/* ---------- Side menu (burger) ---------- */

// Our own PDFs, listed in data/systems.json. An entry with no "systems" shows for
// every game system; otherwise only for the systems it names. An optional "sets" list
// narrows it further to those scenario set ids (e.g. ["compendium"]).
function menuDownloads() {
  const set = activeSet().id;
  return app.downloads.filter((x) => x?.file && x?.title
    && (!x.systems || x.systems.includes(app.state.system))
    && (!x.sets || x.sets.includes(set)));
}

// The system's scenario sets, but only when there is a choice to make.
function menuSets() {
  const sets = setsOf(systemEntry(app.state.system));
  return sets.length > 1 ? sets : [];
}

// The table size switch, with a line about the chosen size. Only shown with a choice.
function menuTablesHtml() {
  const entry = systemEntry(app.state.system);
  const tables = tablesOf(entry);
  if (tables.length < 2) return '';
  const current = activeTable(entry);
  return `
    <p class="drawer-label" id="drawer-tables-label">Table size</p>
    <div class="seg drawer-seg drawer-sizes" role="group" aria-labelledby="drawer-tables-label">${tables.map((t) => `
      <button type="button" data-action="table" data-id="${esc(t.id)}" aria-pressed="${t.id === current.id}">${esc(t.name ?? t.id)}</button>`).join('')}
    </div>
    ${current.description ? `<p class="drawer-link-desc drawer-size-desc">${esc(current.description)}</p>` : ''}`;
}

const THEME_NAMES = { auto: 'Auto', light: 'Light', dark: 'Dark' };
const THEME_ICONS = { auto: 'auto', light: 'sun', dark: 'moon' };

// The menu always has the theme switch, so the burger button always shows.
function renderMenu() {
  const sets = menuSets();
  const items = menuDownloads();
  els.menuBtn.hidden = false;
  const current = activeSet().id;
  const setsHtml = sets.length ? `
    <p class="drawer-label" id="drawer-sets-label">Scenario set</p>
    <div class="drawer-sets" role="group" aria-labelledby="drawer-sets-label">${sets.map((s) => `
      <button type="button" class="drawer-link drawer-set" data-action="set" data-id="${esc(s.id)}" aria-pressed="${s.id === current}">
        <span class="drawer-link-title">${esc(s.name)}</span>
        ${s.description ? `<span class="drawer-link-desc">${esc(s.description)}</span>` : ''}
      </button>`).join('')}
    </div>` : '';
  const theme = app.state.theme;
  const themeHtml = `
    <div class="drawer-theme">
    <p class="drawer-label" id="drawer-theme-label">Theme</p>
    <div class="seg drawer-seg" role="group" aria-labelledby="drawer-theme-label">${THEMES.map((t) => `
      <button type="button" data-action="theme" data-id="${t}" aria-pressed="${t === theme}" aria-label="${THEME_NAMES[t]}" title="${THEME_NAMES[t]}"><svg class="icon" aria-hidden="true"><use href="#i-${THEME_ICONS[t]}"/></svg></button>`).join('')}
    </div>
    </div>`;
  // target=_blank keeps the installed app on screen: in an iPhone home-screen app a
  // same-window PDF has no back button. The list is only rewritten when it changed,
  // so a re-render never steals focus from an open menu.
  const links = items.map((x) => `
    <a class="drawer-link" href="${esc(x.file)}" download target="_blank" rel="noopener" data-action="menu-close">
      <span class="drawer-link-title">${esc(x.title)}<span class="sr-only"> (PDF)</span></span>
      ${x.description ? `<span class="drawer-link-desc">${esc(x.description)}</span>` : ''}
    </a>`).join('');
  const tablesHtml = menuTablesHtml();
  const html = [setsHtml, tablesHtml].filter(Boolean).map((h) => `${h}<hr class="drawer-rule">`).join('')
    + (links ? `<p class="drawer-label">Downloads</p>${links}` : '') + themeHtml;
  if (html === app.menuHtml) return;
  app.menuHtml = html;
  els.menuList.innerHTML = html;
}

const menuIsOpen = () => els.drawer.classList.contains('open');

function openMenu() {
  if (menuIsOpen() || els.menuBtn.hidden) return;
  els.drawer.classList.add('open');
  els.scrim.classList.add('show');
  document.documentElement.classList.add('menu-open');
  els.menuBtn.setAttribute('aria-expanded', 'true');
  // Focus starts on the active scenario set, else the current theme (the first controls in the menu).
  (els.drawer.querySelector('.drawer-set[aria-pressed="true"], .drawer-seg [aria-pressed="true"]') ?? els.drawer.querySelector('.drawer-close')).focus();
}

function closeMenu({ focus = true } = {}) {
  if (!menuIsOpen()) return;
  els.drawer.classList.remove('open');
  els.scrim.classList.remove('show');
  document.documentElement.classList.remove('menu-open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
  if (focus) els.menuBtn.focus();
}

// Escape closes the menu, and Tab stays inside it while it's open.
function menuKeys(e) {
  if (!menuIsOpen()) return;
  if (e.key === 'Escape') { closeMenu(); return; }
  if (e.key !== 'Tab') return;
  const focusable = [...els.drawer.querySelectorAll('a[href], button')];
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const outside = !els.drawer.contains(document.activeElement);
  if (outside || (e.shiftKey && document.activeElement === first)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

// Auto removes data-theme so the CSS follows the device; Light and Dark set it.
function applyTheme() {
  const theme = app.state.theme;
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  syncThemeColor();
}

function syncThemeColor() {
  const bar = getComputedStyle(document.documentElement).getPropertyValue('--bar').trim();
  if (bar && els.themeColor) els.themeColor.content = bar;
}

function mapHtml() {
  const opts = pickedOptions();
  const zone = opts.find((o) => o.diagram);
  return renderMap({
    table: activeTable(),
    diagram: zone?.diagram,
    markers: opts.flatMap((o) => o.markers ?? []),
    names: playerNames(),
    emptyText: app.data.emptyMapText ?? 'Choose deployment zones',
  });
}

function fullRules(key, item, label = 'Full rules') {
  if (!item.full) return '';
  return `<details class="full" data-key="${esc(key)}" ${app.open.has(key) ? 'open' : ''}>
    <summary>${icon('book')} ${esc(label)} ${icon('chevron', 'icon chev')}</summary>
    <div class="rich">${richText(item.full, textOpts())}</div>
    ${textCredit(item)}${scaledNote()}
  </details>`;
}

// Under rule text whose distances are shown scaled for the table (half scale).
function scaledNote() {
  const t = activeTable();
  if (!t.scale || t.scale === 1) return '';
  const how = t.scale === 0.5 ? 'halved' : 'scaled';
  return `<p class="text-credit">Distances ${how} for the ${esc(t.label)} (dotted underline).</p>`;
}

// The chosen table's reminder under the map, for sizes other than the standard one.
function sizeNote() {
  const t = activeTable();
  return t.note ? `<p class="size-note">${icon('info')} <span>${esc(t.note)}</span></p>` : '';
}

// Credit right under official wording, since this view has no source note.
function textCredit(item) {
  const { book, rights, verbatim } = app.data.source ?? {};
  if (!verbatim || !rights) return '';
  return `<p class="text-credit">From the ${esc(book)}${item.page ? `, p. ${esc(item.page)}` : ''}. All rights to this text belong to ${esc(rights)}.</p>`;
}

/* ---------- Scenario view ---------- */

// "Roll all" for the rulebook's three tables; "Roll D10" when a set has a single table
// (Commander's Compendium), since there is only one thing to roll.
function rollAllButton() {
  const cats = app.data.categories.filter(rollable);
  if (!cats.length) return '';
  const one = cats.length === 1 ? cats[0] : null;
  const label = one ? `Roll D${one.die ?? 6}` : 'Roll all';
  const aria = one ? ` aria-label="Roll a D${one.die ?? 6} for ${esc(one.name)}"` : '';
  return `<button type="button" class="btn primary small" data-action="roll-all"${aria}>${icon('dice')} ${label}</button>`;
}

function scenarioView() {
  const d = app.data;
  const anyPicked = pickedOptions().length > 0;
  return `<section class="stack">
    <article class="card mission">
      <header class="card-head">
        <div>
          <p class="eyebrow">${esc(eyebrowText())}</p>
          <h2>Battle scenario</h2>
        </div>
        <div class="head-actions">
          <button type="button" class="btn small" data-action="reset-scenario" aria-label="Reset the scenario choices" ${anyPicked ? '' : 'disabled'}>${icon('reset')} Reset</button>
          ${rollAllButton()}
        </div>
      </header>
      ${mapHtml()}
      ${sizeNote()}
      <ul class="picks">
        ${d.categories.map((c) => {
          const o = picked(c.id);
          const blocker = o && blockedBy(o, c.id);
          return `<li><button type="button" data-action="jump" data-target="cat-${esc(c.id)}" class="${blocker ? 'conflict' : ''}">
            <span class="k">${icon(c.icon)} ${esc(c.shortName ?? c.name)}</span>
            <span class="v">${o ? esc(o.name) : '<em>Not chosen</em>'}</span>
          </button></li>`;
        }).join('')}
      </ul>
      <div class="mission-actions">
        <button type="button" class="btn" data-action="view" data-view="rules">${icon('book')} Rules</button>
        <button type="button" class="btn primary" data-action="view" data-view="battle">${icon('flag')} Battle</button>
      </div>
    </article>
    ${d.categories.map(categoryCard).join('')}
  </section>`;
}

function categoryCard(c) {
  const sel = picked(c.id);
  const rolled = app.rolls[c.id];
  const die = c.die ?? 6;
  return `<article class="card" id="cat-${esc(c.id)}">
    <header class="card-head">
      <h2>${icon(c.icon)} ${esc(c.name)}</h2>
      ${rollable(c) ? `<button type="button" class="btn small" data-action="roll" data-cat="${esc(c.id)}" aria-label="Roll a D${die} for ${esc(c.name)}">${icon('dice')} D${die}</button>` : ''}
    </header>
    <div class="chips" role="group" aria-label="${esc(c.name)}">
      ${c.options.map((o) => `<button type="button" class="chip" aria-pressed="${sel?.id === o.id}" data-action="pick" data-cat="${esc(c.id)}" data-opt="${esc(o.id)}">
        ${o.roll ? `<span class="roll" aria-label="Roll ${esc(rollLabel(o.roll))}">${esc(rollLabel(o.roll))}</span>` : ''}${esc(o.name)}
      </button>`).join('')}
    </div>
    ${sel ? `<div class="detail">
      ${rolled ? `<p class="rolled">${icon('dice')} Rolled a ${rolled}</p>` : ''}
      ${rolled && sel.rollNote ? `<p class="roll-note">${icon('info')} <span>${esc(sel.rollNote)}</span></p>` : ''}
      ${conflictNote(sel, c)}
      <h3>${esc(sel.name)} ${pageRef(sel)}</h3>
      <p class="summary">${inlineText(sel.summary, textOpts())}</p>
      ${fullRules(`${c.id}:${sel.id}`, sel)}
    </div>` : `<div class="detail"><p class="empty">${esc(c.prompt ?? 'Pick an option or roll the dice.')}</p></div>`}
  </article>`;
}

function conflictNote(opt, c) {
  const blocker = blockedBy(opt, c.id);
  if (!blocker) return '';
  return `<p class="warn">${icon('info')} <span>${esc(blocker.name)} doesn't allow ${esc(opt.name)}. Roll the ${esc((c.shortName ?? c.name).toLowerCase())} again or pick another.</span></p>`;
}

/* ---------- Battle view ---------- */

function battleView() {
  const d = app.data;
  return `<section class="stack">
    <div class="mission-strip">
      ${d.categories.map((c) => {
        const o = picked(c.id);
        return `<button type="button" class="pill ${o ? '' : 'unset'}" data-action="view" data-view="${o ? 'rules' : 'scenario'}" aria-label="${esc(c.name)}: ${o ? esc(o.name) : 'not chosen'}">
          ${icon(c.icon)}<span>${o ? esc(o.name) : `No ${esc((c.shortName ?? c.name).toLowerCase())}`}</span></button>`;
      }).join('')}
    </div>
    ${turnCard()}
    <div class="players">${app.state.game.players.map(playerCard).join('')}</div>
    <p class="standing">${standingHtml()}</p>
    ${logCard()}
    <button type="button" class="btn block danger" data-action="new-game">${icon('reset')} New game</button>
  </section>`;
}

function turnCard() {
  const g = app.state.game;
  const { base, ext, max } = turnLimits();
  const extraOk = ext && g.extraRoll != null && g.extraRoll >= ext.on;
  let panel = '';

  if (g.over) {
    const tb = tiebreakText();
    panel = `<div class="turn-panel over">
      <p><strong>Battle over.</strong> ${esc(resultText())}</p>
      ${tb ? `<p class="tb">${icon('crosshair')} ${esc(tb)}</p>` : ''}
      <div class="row">
        <button type="button" class="btn small" data-action="new-game">${icon('reset')} New game</button>
        <button type="button" class="btn small" data-action="resume">Resume</button>
      </div></div>`;
  } else if (g.turn === base && ext && !extraOk) {
    panel = `<div class="turn-panel">
      <p>${esc(ext.summary)}</p>
      <div class="row">
        <button type="button" class="btn small primary" data-action="extra-roll">${icon('dice')} Roll D${ext.die ?? 6}</button>
        <button type="button" class="btn small" data-action="end">${icon('flag')} End battle</button>
      </div></div>`;
  } else if (g.turn === base && extraOk) {
    panel = `<div class="turn-panel">
      <p>Rolled a <strong>${g.extraRoll}</strong>, so turn ${base + 1} will be played. Tap + when you get there.</p></div>`;
  } else if (g.turn >= max) {
    panel = `<div class="turn-panel">
      <p>Final turn. Add up victory points when it ends.</p>
      <div class="row"><button type="button" class="btn small primary" data-action="end">${icon('flag')} End battle</button></div></div>`;
  }

  const ofText = g.turn > base ? 'extra turn' : `of ${base}`;
  return `<article class="card turn">
    <div class="turn-row">
      <button type="button" class="round-btn" data-action="turn" data-d="-1" aria-label="Previous turn" ${g.turn <= 1 ? 'disabled' : ''}>${icon('minus')}</button>
      <div class="turn-num" aria-live="polite"><span class="label">Turn</span><span class="num">${g.turn}</span><span class="of">${ofText}</span></div>
      <button type="button" class="round-btn" data-action="turn" data-d="1" aria-label="Next turn" ${g.turn >= max || g.over ? 'disabled' : ''}>${icon('plus')}</button>
    </div>
    ${panel}
  </article>`;
}

function scoringEvents() {
  const seen = new Set();
  return pickedOptions().flatMap((o) => o.scoring ?? []).filter((s) => {
    const key = `${s.label}|${s.points}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function playerCard(p, i) {
  const quick = scoringEvents();
  const unit = scoreUnit();
  const n = i + 1;
  return `<article class="card player p${n}">
    <label class="sr-only" for="pname${i}">Player ${n} name</label>
    <div class="name-field">
      <input id="pname${i}" class="name" data-player="${i}" value="${esc(p.name)}" maxlength="24" autocomplete="off" autocapitalize="words" enterkeyhint="done" spellcheck="false">
      <label class="name-edit" for="pname${i}" aria-hidden="true">${icon('pen')}</label>
    </div>
    <div class="vp" aria-live="polite"><span class="num">${p.vp}</span><span class="unit">${esc(unit)}</span></div>
    <div class="vp-btns">
      <button type="button" class="btn" data-action="score" data-p="${i}" data-d="-1" aria-label="Remove 1 ${esc(unit)} from ${esc(p.name)}">${icon('minus')}</button>
      <button type="button" class="btn" data-action="score" data-p="${i}" data-d="1" aria-label="Add 1 ${esc(unit)} to ${esc(p.name)}">${icon('plus')}</button>
    </div>
    ${killsRow(p, i)}
    ${quick.length ? `<div class="quick">${quick.map((s) => `
      <button type="button" class="${s.endsGame ? 'ends' : ''}" data-action="score" data-p="${i}" data-d="${+s.points}" data-label="${esc(s.label)}" ${s.endsGame ? 'data-ends="1"' : ''}>
        ${s.endsGame ? icon('trophy') : `<b>${s.points > 0 ? '+' : ''}${+s.points}</b>`}<span>${esc(s.label)}</span>
      </button>`).join('')}</div>` : ''}
  </article>`;
}

// Enemy units destroyed: counted for the tie-breaker, and worth VP in scenarios with "killVP".
function killsRow(p, i) {
  const per = killVP();
  if (!app.data.game?.tiebreak && !per) return '';
  const kills = p.kills ?? 0;
  const every = killsPerVP();
  return `<div class="kills">
    <div class="k-head">
      <span class="k-label">${icon('crosshair')} Kills</span>
      ${per ? `<small>+${per} ${esc(scoreUnit())} ${every > 1 ? `per ${every} kills` : 'each'}</small>` : '<small>tie-break</small>'}
    </div>
    <div class="k-ctrl">
      <button type="button" class="k-btn" data-action="kill" data-p="${i}" data-d="-1" aria-label="Remove a kill from ${esc(p.name)}" ${kills ? '' : 'disabled'}>${icon('minus')}</button>
      <span class="k-num" aria-live="polite">${kills}</span>
      <button type="button" class="k-btn" data-action="kill" data-p="${i}" data-d="1" aria-label="${esc(p.name)} destroyed an enemy unit">${icon('plus')}</button>
    </div>
  </div>`;
}

// The main result of the battle, and whether it counts as a draw.
function outcome() {
  const g = app.state.game;
  const [a, b] = g.players;

  // A game-ending event (briefcase off the table, base destroyed) decides the
  // battle outright. If both sides did it in the same turn, it's a draw.
  if (g.endedBy) {
    const enders = new Set(g.log.filter((e) => e.ends && e.turn === g.turn).map((e) => e.p));
    if (enders.size > 1) return { draw: true, text: 'Draw: both sides did it in the same turn.' };
    const reason = g.endedBy.label.replace(/\s*\(wins\)\s*$/i, '').toLowerCase();
    return { draw: false, text: `${g.players[g.endedBy.p].name} wins (${reason}).` };
  }

  if (drawUnlessEnded()) return { draw: true, text: 'Draw: nobody completed the objective.' };

  const margin = winMargin();
  const diff = Math.abs(a.vp - b.vp);
  if (diff === 0) return { draw: true, text: `Draw at ${a.vp}–${b.vp}.` };
  const [w, l] = a.vp > b.vp ? [a, b] : [b, a];
  if (diff < margin) return { draw: true, text: `Draw: ${w.name} is only ${diff} ahead and needs ${margin} to win.` };
  return { draw: false, text: `${w.name} wins ${w.vp}–${l.vp}.` };
}

function resultText() { return outcome().text; }

// Optional rulebook tie-breaker for drawn games: score them as Seek and Destroy.
function tiebreakText() {
  const tb = tiebreakRule();
  if (!tb || !outcome().draw) return '';
  const [a, b] = app.state.game.players;
  const ka = a.kills ?? 0;
  const kb = b.kills ?? 0;
  if (Math.abs(ka - kb) >= (tb.margin ?? 2)) {
    const [w, hi, lo] = ka > kb ? [a, ka, kb] : [b, kb, ka];
    return `Tie-break: ${w.name} takes a winning draw on kills (${hi}–${lo}).`;
  }
  return `Tie-break on kills (${ka}–${kb}): still a draw.`;
}

function standingHtml() {
  const g = app.state.game;
  const [a, b] = g.players;
  if (g.over) {
    const tb = tiebreakText();
    return `${icon('trophy')} <span>${esc(resultText())}</span>${tb ? `<small class="tb">${esc(tb)}</small>` : ''}`;
  }
  if (drawUnlessEnded()) return 'No winner yet <small>(a draw unless someone completes the objective)</small>';
  if (a.vp === b.vp) return `All square at ${a.vp} ${esc(scoreUnit())}`;
  const margin = winMargin();
  const [lead, diff] = a.vp > b.vp ? [a, a.vp - b.vp] : [b, b.vp - a.vp];
  return diff < margin
    ? `${esc(lead.name)} leads by ${diff} <small>(needs ${margin} to win)</small>`
    : `${esc(lead.name)} leads by ${diff}`;
}

function logCard() {
  const { log, players } = app.state.game;
  const shown = log.slice(0, 25);
  return `<article class="card log">
    <header class="card-head">
      <h2>${icon('clock')} Battle log</h2>
      <button type="button" class="btn small" data-action="undo" ${log.length ? '' : 'disabled'}>${icon('undo')} Undo</button>
    </header>
    ${log.length ? `<ol>${shown.map((e) => `<li>
        <span class="t">T${e.turn}</span>
        <span class="who p${e.p + 1}">${esc(players[e.p]?.name ?? `Player ${e.p + 1}`)}</span>
        <span class="what">${esc(e.label)}</span>
        <span class="d">${logDelta(e, true)}</span>
      </li>`).join('')}</ol>${log.length > shown.length ? `<p class="more">${log.length - shown.length} older entries hidden.</p>` : ''}`
      : '<p class="empty">Score changes will show up here.</p>'}
  </article>`;
}

// "+3", "+1 kill" or "+1 +1 kill" for a log entry (score change, then kills change).
function logDelta(e, html = false) {
  const signed = (n) => `${n > 0 ? '+' : ''}${n}`;
  const parts = [];
  if (e.d) parts.push(signed(e.d));
  if (e.k) {
    const kills = `${signed(e.k)} kill${Math.abs(e.k) === 1 ? '' : 's'}`;
    parts.push(html ? `<small>${kills}</small>` : kills);
  }
  return parts.join(' ') || '0';
}

/* ---------- Rules view ---------- */

function rulesView() {
  const d = app.data;
  const full = app.state.rulesMode === 'full';
  return `<section class="stack">
    <div class="rules-head">
      <div><p class="eyebrow">${esc(eyebrowText())}</p><h2>Rules reference</h2></div>
      <div class="seg" role="group" aria-label="Detail level">
        <button type="button" data-action="rules-mode" data-mode="summary" aria-pressed="${!full}">Summary</button>
        <button type="button" data-action="rules-mode" data-mode="full" aria-pressed="${full}">Full</button>
      </div>
    </div>
    <h3 class="section-title">This battle</h3>
    ${d.categories.map((c) => ruleCard(picked(c.id), full, { kicker: c.name, icon: c.icon, map: true })).join('')}
    ${tableCard(full)}
    ${generalCards(d.general ?? [], full)}
    <p class="disclaimer">${sourceNote(d.source)}Unofficial, non-commercial fan-made tool, not affiliated with Warlord Games.</p>
  </section>`;
}

// General rule cards, under one heading per "group" (default: "General rules").
function generalCards(items, full) {
  let group = null;
  return items.map((g) => {
    const name = g.group ?? 'General rules';
    const heading = name === group ? '' : `<h3 class="section-title">${esc(name)}</h3>`;
    group = name;
    return heading + ruleCard(forTable(g), full, { icon: g.icon ?? 'book' });
  }).join('');
}

// Where the rules come from and who owns them. Warlord Games allows its rules text
// here only with this citation, so keep "rights" set in its data files.
// "verbatim": true = everything is as written; "full" = only the full text is.
function sourceNote(source) {
  if (!source?.book) return '';
  const book = esc(source.book);
  let origin = `Rules paraphrased from the ${book}; page numbers refer to that book. `;
  if (source.verbatim === 'full') origin = `Full rules as written in the ${book}; summaries are paraphrased. Page numbers refer to that book. `;
  else if (source.verbatim) origin = `Content as written in the ${book}; page numbers refer to that document. `;
  const t = activeTable();
  const scaled = t.scale && t.scale !== 1 ? `On the ${esc(t.label)}, distances are shown ${t.scale === 0.5 ? 'halved' : 'scaled'}. ` : '';
  return origin + scaled + (source.rights ? `All rights to the rules text belong to ${esc(source.rights)}. ` : '');
}

// The chosen table size, as part of this battle. Its text is this app's own, written
// for that size, so it's never scaled. Only shown when the system offers several sizes.
function tableCard(full) {
  const entry = systemEntry(app.state.system);
  if (tablesOf(entry).length < 2) return '';
  const t = activeTable(entry);
  const item = { name: t.name, page: t.page, summary: t.summary ?? '', full: t.full };
  return ruleCard(item, full, { kicker: 'Table size', icon: 'map', plain: true });
}

function ruleCard(item, full, { kicker, icon: ic, map, plain } = {}) {
  const eyebrow = kicker ? `<p class="eyebrow">${icon(ic)} ${esc(kicker)}</p>` : '';
  if (!item) {
    return `<article class="card rule">${eyebrow}
      <p class="empty">Not chosen yet. <button type="button" class="link" data-action="view" data-view="scenario">Choose one</button></p></article>`;
  }
  const heading = kicker ? esc(item.name) : `${icon(ic)} ${esc(item.name)}`;
  const opts = plain ? {} : textOpts();
  return `<article class="card rule">${eyebrow}
    <h3 class="${kicker ? '' : 'with-icon'}">${heading} ${pageRef(item)}</h3>
    ${map && item.diagram ? mapHtml() : ''}
    ${full ? `<div class="rich">${richText(item.full ?? item.summary, opts)}</div>` : `<p class="summary">${inlineText(item.summary, opts)}</p>`}
  </article>`;
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

let toastTimer;
function toast(message, ms = 2600) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

// Short haptic tick on phones that support it (only after a real tap).
function buzz() {
  if (navigator.userActivation?.hasBeenActive === false) return;
  navigator.vibrate?.(12);
}

function setView(view) {
  if (!VIEWS.includes(view)) return;
  app.state.view = view;
  save();
  render();
  window.scrollTo({ top: 0 });
}

// Roll on a category's table. Options without a "roll" (e.g. Grand Tactical) are
// only chosen by agreement. When two options share a result, the first one listed
// wins (Compendium D10 of 3: Breakthrough on Long Edges, not Quarters). If another
// pick rules the result out (Breakthrough forbids Fog of War), re-roll, as the
// rulebook says.
function rollCategory(catId) {
  const c = category(catId);
  const byTable = c.options.some((o) => o.roll?.length);
  const sides = byTable ? c.die ?? 6 : c.options.length;
  const skipped = [];
  let n;
  let opt;
  for (let tries = 0; tries < 30; tries++) {
    n = rollDie(sides);
    opt = byTable ? c.options.find((o) => o.roll?.includes(n)) : c.options[n - 1];
    const blocker = opt && blockedBy(opt, catId);
    if (!blocker) break;
    skipped.push({ n, opt, blocker });
  }
  if (opt) currentPicks()[catId] = opt.id;
  app.rolls[catId] = n;
  return { c, n, opt, skipped };
}

// The option's "rollNote" (Breakthrough: roll a D6 for deployment) follows the result.
function rollMessage({ n, opt, skipped }) {
  const result = opt ? `${n}: ${opt.name}` : `${n}, but no option matches that roll`;
  const note = opt?.rollNote ? `. ${opt.rollNote}` : '';
  if (!skipped.length) return `Rolled a ${result}${note}`;
  const first = skipped[0];
  return `Rolled ${first.n} (${first.opt.name} isn't allowed with ${first.blocker.name}). Re-rolled ${result}${note}`;
}

function score(p, d, label, ends) {
  const g = app.state.game;
  const player = g.players[p];
  const next = Math.max(0, player.vp + d);
  const delta = next - player.vp;
  if (!delta) return;
  player.vp = next;
  const entry = { p, d: delta, label: label || (delta > 0 ? 'Points added' : 'Points removed'), turn: g.turn };
  if (ends && delta > 0) {
    entry.ends = true;
    g.endedBy ??= { p, label: entry.label };
    g.over = true;
  }
  g.log.unshift(entry);
  if (g.log.length > 200) g.log.length = 200;
  buzz();
  save();
  render();
  if (entry.ends) toast(`Battle over: ${resultText()}`);
}

// Record an enemy unit destroyed (or remove one). In scenarios where kills
// score VP (Seek and Destroy, Grand Tactical) the VP follow automatically.
function addKill(p, dk) {
  const g = app.state.game;
  const player = g.players[p];
  const before = player.kills ?? 0;
  const after = Math.max(0, before + dk);
  const k = after - before;
  if (!k) return;
  player.kills = after;
  let d = 0;
  const per = killVP();
  if (per) {
    // Whole awards only: with "killsPerVP": 2 the 1st kill scores nothing and the 2nd scores.
    const every = killsPerVP();
    const awards = Math.floor(after / every) - Math.floor(before / every);
    const vp = Math.max(0, player.vp + awards * per);
    d = vp - player.vp;
    player.vp = vp;
  }
  g.log.unshift({ p, d, k, label: k > 0 ? 'Enemy unit destroyed' : 'Kill removed', turn: g.turn });
  if (g.log.length > 200) g.log.length = 200;
  buzz();
  save();
  render();
}

const actions = {
  system: ({ id }) => switchSystem(id),

  view: ({ view }) => setView(view),

  menu: () => openMenu(),

  // Switch scenario set (e.g. Standard Scenarios / Commander's Compendium) from the menu.
  set: async ({ id }) => {
    closeMenu();
    if (id === activeSet().id) return;
    await switchSystem(app.state.system, id);
    window.scrollTo({ top: 0 });
    toast(`Switched to ${activeSet().name}`);
  },

  // Switch table size (6' × 4', 4' × 4', 3' × 3') from the menu. The menu stays open,
  // like the theme switch, so the line about the chosen size is visible.
  table: ({ id }) => {
    const entry = systemEntry(app.state.system);
    if (id === activeTable(entry).id || !tablesOf(entry).some((t) => t.id === id)) return;
    app.state.tables[entry.id] = id;
    save();
    render();
    els.drawer.querySelector(`.drawer-sizes [data-id="${id}"]`)?.focus();
    toast(`Table size: ${activeTable(entry).name}`);
  },

  'menu-close': () => closeMenu(),

  jump: ({ target }) => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),

  pick: ({ cat, opt }) => {
    currentPicks()[cat] = opt;
    delete app.rolls[cat];
    save();
    render();
  },

  roll: ({ cat }) => {
    const result = rollCategory(cat);
    buzz();
    save();
    render();
    toast(rollMessage(result), result.opt?.rollNote ? 6000 : undefined);
  },

  'roll-all': () => {
    // In rulebook order (victory, zones, type), so later rolls respect earlier picks.
    const results = app.data.categories.filter(rollable).map((c) => rollCategory(c.id));
    const rerolled = results.flatMap((r) => r.skipped.map((s) => s.opt.name));
    buzz();
    save();
    render();
    // A single table (Commander's Compendium) gets the full message, mission name included.
    if (results.length === 1) toast(rollMessage(results[0]), results[0].opt?.rollNote ? 6000 : undefined);
    else toast(`Rolled ${results.map((r) => r.n).join(' · ')}${rerolled.length ? ` (re-rolled ${rerolled[0]})` : ''}`);
  },

  // Clears this system's choices and dice results. The game (turn, scores, log)
  // is left alone; that is what "New game" is for.
  'reset-scenario': () => {
    if (!pickedOptions().length) return;
    if (!confirm('Reset the scenario? Your chosen options and dice results will be cleared.')) return;
    app.state.picks[app.data.id] = {};
    app.rolls = {};
    save();
    render();
    toast('Scenario reset');
  },

  turn: ({ d }) => {
    const g = app.state.game;
    const { base, max } = turnLimits();
    const next = Math.min(max, Math.max(1, g.turn + Number(d)));
    if (next === g.turn) return;
    g.turn = next;
    if (next < base) { g.extraRoll = null; g.over = false; }
    save();
    render();
  },

  'extra-roll': () => {
    const g = app.state.game;
    const { base, ext } = turnLimits();
    const n = rollDie(ext.die ?? 6);
    g.extraRoll = n;
    if (n >= ext.on) {
      toast(`Rolled a ${n}: play turn ${base + 1}`);
    } else {
      g.over = true;
      toast(`Rolled a ${n}: the battle ends`);
    }
    buzz();
    save();
    render();
  },

  end: () => {
    app.state.game.over = true;
    save();
    render();
  },

  resume: () => {
    const g = app.state.game;
    const { ext } = turnLimits();
    g.over = false;
    g.endedBy = null;
    if (ext && g.extraRoll != null && g.extraRoll < ext.on) g.extraRoll = null;
    save();
    render();
  },

  score: ({ p, d, label, ends }) => score(Number(p), Number(d), label, ends === '1'),

  kill: ({ p, d }) => addKill(Number(p), Number(d)),

  undo: () => {
    const g = app.state.game;
    const e = g.log.shift();
    if (!e) return;
    const player = g.players[e.p];
    player.vp = Math.max(0, player.vp - (e.d ?? 0));
    if (e.k) player.kills = Math.max(0, (player.kills ?? 0) - e.k);
    if (e.ends && !g.log.some((x) => x.ends)) {
      g.over = false;
      g.endedBy = null;
    }
    save();
    render();
    toast(`Undid ${logDelta(e)} for ${player.name}`);
  },

  'new-game': () => {
    if (!confirm('Start a new game? Turn, scores and the battle log will be reset. Player names are kept.')) return;
    app.state.game = newGame(app.state.game.players);
    save();
    render();
    toast('New game started');
  },

  'rules-mode': ({ mode }) => {
    app.state.rulesMode = mode === 'full' ? 'full' : 'summary';
    save();
    render();
  },

  // Auto / Light / Dark from the menu. The menu stays open so the change is visible,
  // and focus goes back to the chosen button after the menu is redrawn.
  theme: ({ id }) => {
    if (!THEMES.includes(id) || id === app.state.theme) return;
    app.state.theme = id;
    save();
    applyTheme();
    renderMenu();
    els.drawer.querySelector(`.drawer-seg [data-id="${id}"]`)?.focus();
  },

  'dismiss-notice': () => {
    app.state.dismissed[app.data.id] = true;
    save();
    renderNotice();
  },
};

function bindEvents() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled || !app.data) return;
    const run = actions[el.dataset.action];
    if (!run) return;
    Promise.resolve(run({ ...el.dataset })).catch((err) => {
      console.error(err);
      toast(err.message);
    });
  });

  // Player names: save while typing, without re-rendering (keeps focus).
  document.addEventListener('input', (e) => {
    const input = e.target.closest('input[data-player]');
    if (!input) return;
    app.state.game.players[Number(input.dataset.player)].name = input.value;
    save();
  });

  document.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-player]');
    if (!input) return;
    const i = Number(input.dataset.player);
    const name = input.value.trim() || `Player ${i + 1}`;
    app.state.game.players[i].name = name;
    input.value = name;
    save();
    const standing = els.view.querySelector('.standing');
    if (standing) standing.innerHTML = standingHtml();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches?.('input[data-player]')) e.target.blur();
    menuKeys(e);
  });

  // Remember which "Full rules" panels are open across re-renders.
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.dataset.key) return;
    if (d.open) app.open.add(d.dataset.key);
    else app.open.delete(d.dataset.key);
  }, true);

  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', syncThemeColor);
}
