(() => {
'use strict';
const _replace = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...kids) {
  return _replace.apply(this, kids.flat(Infinity).filter((c) => c != null && c !== false));
};
const root = document.getElementById('app');
const THEMES = ['sky', 'midnight'];
const getTheme = () => { try { return localStorage.getItem('lumira.theme') || 'sky'; } catch { return 'sky'; } };
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('lumira.theme', t); } catch { /* private mode */ }
}
const LAYOUTS = ['auto', 'desktop', 'mobile'];
const getLayout = () => { try { return localStorage.getItem('lumira.layout') || 'auto'; } catch { return 'auto'; } };
const layoutListeners = new Set();
/** The layout actually in use right now ('auto' follows the screen width). */
const effectiveLayout = () => { const l = getLayout(); return l !== 'auto' ? l : ((window.innerWidth || 1200) <= 980 ? 'mobile' : 'desktop'); };
function setLayout(l) {
  if (l === 'auto') document.documentElement.removeAttribute('data-layout'); else document.documentElement.setAttribute('data-layout', l);
  try { localStorage.setItem('lumira.layout', l); } catch { /* private mode */ }
  // "Desktop" on a phone needs a wide viewport, otherwise the page just looks cramped
  const meta = document.querySelector?.('meta[name=viewport]');
  if (meta) meta.setAttribute('content', l === 'desktop' && (window.screen?.width || 1200) < 980 ? 'width=1280' : 'width=device-width, initial-scale=1');
  layoutListeners.forEach((fn) => fn());
}
const S = { me: null, bot: 'Lumira', socket: null, view: null, tok: 0, maint: null };

// ---------- helpers ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = true;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  if (value !== undefined) el.value = value;
  return el;
}
const ic = (n, cls = '') => h('img', { class: `ic ${cls}`, src: `/assets/emojis/${n}.png`, alt: '', draggable: 'false' });
const SVG = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
  grip: '<circle class="d" cx="9" cy="6" r="1.4"/><circle class="d" cx="15" cy="6" r="1.4"/><circle class="d" cx="9" cy="12" r="1.4"/><circle class="d" cx="15" cy="12" r="1.4"/><circle class="d" cx="9" cy="18" r="1.4"/><circle class="d" cx="15" cy="18" r="1.4"/>',
};
function svg(name) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.setAttribute('viewBox', '0 0 24 24'); e.setAttribute('class', 'sv'); e.innerHTML = SVG[name];
  return e;
}
const eq = (off) => h('span', { class: `eq${off ? ' off' : ''}` }, h('i'), h('i'), h('i'), h('i'));
const fmt = (ms) => {
  if (!ms || ms < 0) return '0:00';
  const s = Math.floor(ms / 1000), hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
const total = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
function toast(msg, err) {
  const t = h('div', { class: `toast${err ? ' err' : ''}` }, ic(err ? 'cross' : 'check'), msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), 4200);
}
async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { if (S.me) { S.me = null; boot(); } throw new Error(data.error || 'Session expired.'); }
  if (!r.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
function modal(title, ...content) {
  const close = () => bg.remove();
  const bg = h('div', { class: 'modal-bg', onclick: (e) => e.target === bg && close() }, h('div', { class: 'modal' }, h('h2', {}, title), content));
  document.body.append(bg);
  return close;
}
const askName = (title, initial = '') => new Promise((res) => {
  const input = h('input', { class: 'input', maxlength: '40', value: initial, placeholder: 'Playlist name' });
  const done = (v) => { close(); res(v); };
  const close = modal(title, input, h('div', { class: 'row', style: 'margin-top:18px;justify-content:flex-end' },
    h('button', { class: 'btn', onclick: () => done(null) }, 'Cancel'),
    h('button', { class: 'btn primary', onclick: () => done(input.value.trim() || null) }, 'Save')));
  input.addEventListener('keydown', (e) => e.key === 'Enter' && done(input.value.trim() || null));
  input.focus();
});
const empty = (icon, text) => h('div', { class: 'empty' }, ic(icon), h('div', {}, text));
const skeleton = (n = 6) => h('div', { class: 'grid' }, Array.from({ length: n }, () => h('div', { class: 'skel' })));
const guildIcon = (g) => h('div', { class: 'gicon' }, g.icon ? h('img', { src: g.icon.startsWith('http') ? g.icon : `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128`, alt: '' }) : g.name.slice(0, 2).toUpperCase());
const range = (el) => { el.style.setProperty('--p', `${(el.value - el.min) / (el.max - el.min || 1) * 100}%`); return el; };
const pageHead = (title, sub, ...right) => h('div', { class: 'head' }, h('div', { class: 'grow' }, h('h1', {}, title), sub && h('div', { class: 'sub2' }, sub)), right);

// ---------- realtime ----------
function socket() {
  if (S.socket) return S.socket;
  S.socket = io();
  S.socket.on('state', (st) => S.view?.gid === st.guildId && S.view.onState?.(st));
  S.socket.on('connect', () => S.view?.gid && S.socket.emit('watch', S.view.gid, (a) => a?.ok && S.view.onState?.(a.state)));
  return S.socket;
}

// ---------- shell + router ----------
async function logout() { await fetch('/auth/logout', { method: 'POST' }).catch(() => {}); S.me = null; boot(); }
let popEl = null;
document.addEventListener('click', (e) => {
  if (popEl && !e.target.closest?.('.pop, .avatar-btn')) { popEl.remove(); popEl = null; }
});

function shell(active, gid) {
  layoutListeners.clear();
  const labels = { servers: 'Servers', player: 'Player', settings: 'Settings', playlists: 'Playlists' };
  const nav = (key, href, icon, label) => h('a', { class: `nav${active === key ? ' on' : ''}`, href, onclick: () => closeMenu() }, ic(icon), h('span', {}, label));
  const side = h('aside', { class: 'side' },
    h('div', { class: 'brand' }, h('img', { src: '/assets/emojis/mascot.png', alt: '' }), S.bot),
    nav('servers', '#/', 'users', 'Servers'),
    gid && h('div', { class: 'sub' }, h('div', { class: 'gname trunc', id: 'gname' }, 'Server'),
      nav('player', `#/g/${gid}`, 'play', 'Player'), nav('settings', `#/g/${gid}/settings`, 'eq', 'Settings')),
    nav('playlists', '#/playlists', 'queue', 'Playlists'),
    h('div', { class: 'grow sp' }),
    h('div', { class: 'me' }, h('img', { src: S.me.avatar, alt: '' }), h('span', { class: 'trunc grow' }, S.me.name),
      h('button', { class: 'ib', title: 'Log out', onclick: logout }, ic('cross'))));
  const scrim = h('div', { class: 'scrim', onclick: () => closeMenu() });
  function closeMenu() { side.classList.remove('open'); scrim.classList.remove('show'); }

  const col = h('div', { class: 'col' });
  const layoutBtn = h('button', { class: 'ib' });
  const paintLayoutBtn = () => {
    layoutBtn.title = `View: ${getLayout()} — click to switch`;
    layoutBtn.replaceChildren(svg(effectiveLayout() === 'mobile' ? 'phone' : 'monitor'));
  };
  layoutBtn.addEventListener('click', () => setLayout(LAYOUTS[(LAYOUTS.indexOf(getLayout()) + 1) % LAYOUTS.length]));
  layoutListeners.add(paintLayoutBtn); paintLayoutBtn();
  const layoutSeg = () => {
    const seg = h('div', { class: 'seg' });
    const paint = () => seg.replaceChildren(LAYOUTS.map((m) => h('button', { class: getLayout() === m ? 'on' : '', onclick: () => setLayout(m) }, m[0].toUpperCase() + m.slice(1))));
    layoutListeners.add(paint); paint();
    return seg;
  };
  const avatar = h('button', { class: 'avatar-btn', title: S.me.name, onclick: () => {
    if (popEl) { popEl.remove(); popEl = null; return; }
    popEl = h('div', { class: 'pop' },
      h('div', { class: 'who' }, h('img', { src: S.me.avatar, alt: '' }), h('div', { class: 'grow' }, h('b', { class: 'trunc', style: 'display:block' }, S.me.name), h('span', { class: 'small muted' }, `@${S.me.username}`))),
      h('a', { href: '#/' }, ic('users'), 'Servers'), h('a', { href: '#/playlists' }, ic('queue'), 'Playlists'),
      h('div', { class: 'lbl2' }, 'View mode'), layoutSeg(),
      h('button', { onclick: () => { setTheme(THEMES[(THEMES.indexOf(getTheme()) + 1) % THEMES.length]); } }, svg('sun'), 'Switch theme'),
      h('button', { class: 'out', onclick: logout }, ic('cross'), 'Log out'));
    col.append(popEl);
  } }, h('img', { src: S.me.avatar, alt: '' }));
  const top = h('header', { class: 'top' },
    h('button', { class: 'ib menu-btn', title: 'Menu', onclick: () => { side.classList.add('open'); scrim.classList.add('show'); } }, svg('menu')),
    h('div', { class: 'ttl' }, labels[active] ?? S.bot), h('div', { class: 'grow' }),
    layoutBtn,
    h('button', { class: 'ib', title: 'Switch theme', onclick: () => setTheme(THEMES[(THEMES.indexOf(getTheme()) + 1) % THEMES.length]) }, svg('sun')), avatar);
  const main = h('main', { class: 'main' });
  col.append(top, main);
  root.replaceChildren(h('div', { class: 'app' }, side, col), scrim);
  if (S.maint) root.firstChild.prepend(h('div', { class: 'banner' }, ic('warn'), `Maintenance mode — ${S.maint.reason || 'the bot is being updated'}. Playback controls are paused for everyone except the owners.`));
  return main;
}

async function route() {
  if (!S.me) return;
  S.view?.destroy?.();
  if (S.view?.gid) S.socket?.emit('unwatch');
  S.view = null;
  const tok = ++S.tok;
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  let main, page;
  if (a === 'g' && b) { main = shell(c === 'settings' ? 'settings' : 'player', b); page = c === 'settings' ? settingsPage : playerPage; }
  else if (a === 'playlists') { main = shell('playlists'); page = (m, t) => playlistsPage(m, t, b); }
  else { main = shell('servers'); page = serversPage; }
  main.append(skeleton(3));
  try {
    const view = await (a === 'g' && b ? page(main, tok, b) : page(main, tok));
    if (tok !== S.tok) return view?.destroy?.();
    S.view = view || null;
  } catch (e) {
    if (tok === S.tok) main.replaceChildren(empty('warn', e.message));
  }
}
window.addEventListener('hashchange', route);

// ---------- servers ----------
async function serversPage(main, tok, refresh) {
  const { guilds, stats } = await api('GET', `/api/guilds${refresh ? '?refresh=1' : ''}`);
  if (tok !== S.tok) return;
  const stat = (icon, n, label) => h('div', { class: 'card stat' }, h('div', { class: 'ico' }, ic(icon)), h('div', {}, h('b', {}, String(n)), h('span', { class: 'muted small' }, label)));
  const card = (g) => h('a', { class: 'card srv', href: g.botIn ? `#/g/${g.id}` : g.inviteUrl, target: g.botIn ? null : '_blank', rel: 'noopener' },
    g.icon && h('img', { class: 'bg', src: g.icon, alt: '' }),
    h('div', { class: 'in' },
      h('div', { class: 'top' }, guildIcon(g), h('div', { class: 'grow' }, h('b', { class: 'trunc', style: 'display:block' }, g.name),
        h('span', { class: `chip ${g.botIn ? 'ok' : ''}` }, g.botIn ? 'Bot is here' : 'Not added'))),
      g.botIn
        ? h('div', { class: 'np' }, g.now?.title ? [g.now.artwork ? h('img', { src: g.now.artwork, alt: '' }) : ic('note'), h('div', { class: 'grow' }, h('div', { class: 'trunc small' }, g.now.title), h('div', { class: 'small muted' }, `${g.now.listeners} listening`)), eq(g.now.paused)]
          : [ic('stop'), h('span', { class: 'muted small' }, 'Idle — open the player to start')])
        : h('div', { class: 'np' }, ic('heart'), h('span', { class: 'small' }, `Invite ${S.bot} to this server`))));
  const here = guilds.filter((g) => g.botIn), away = guilds.filter((g) => !g.botIn);
  main.replaceChildren(
    pageHead('Your servers', 'Pick a server to control its music.', h('button', { class: 'btn', onclick: () => serversPage(main, S.tok, true).catch((e) => toast(e.message, true)) }, 'Refresh')),
    h('div', { class: 'stats' }, stat('users', stats.servers, 'Servers with the bot'), stat('play', stats.players, 'Playing right now'), stat('heart', stats.listeners, 'Listeners'), stat('crown', guilds.filter((g) => g.manage).length, 'You can manage')),
    here.length ? [h('div', { class: 'sec' }, 'Ready'), h('div', { class: 'grid' }, here.map(card))] : empty('mascot', `No servers yet. Add ${S.bot} to a server you manage.`),
    away.length && [h('div', { class: 'sec', style: 'margin-top:30px' }, 'Add the bot'), h('div', { class: 'grid' }, away.map(card))]);
}

// ---------- player ----------
const FILTERS = [['off', 'No filter'], ['bass', 'Bassboost'], ['nightcore', 'Nightcore'], ['vapor', 'Vaporwave'], ['8d', '8D']];

async function playerPage(main, tok, gid) {
  const [data, hist] = await Promise.all([api('GET', `/api/guilds/${gid}`), api('GET', `/api/guilds/${gid}/history`).catch(() => ({ tracks: [] }))]);
  if (tok !== S.tok) return;
  const { guild, access } = data;
  document.getElementById('gname').textContent = guild.name;
  let st = data.state, at = Date.now(), seeking = false, dragFrom = null, stale = false, history = hist.tracks, found = null, lastCur = st.current?.id, prevVol = 80, sheetOpen = false, timer;
  const can = access.canControl;
  main.classList.add('has-dock');

  const vcSel = h('select', {}, h('option', { value: '' }, 'Voice channel'), guild.voice.map((v) => h('option', { value: v.id }, v.name)));
  vcSel.value = access.voiceChannelId || '';
  const input = h('input', { class: 'input', placeholder: 'Search songs, artists, or paste a link' });
  const tilesBox = h('div', {}), nextBox = h('div', { class: 'next-list' });
  const dock = h('div', { class: 'dock' });
  const nowCard = h('section', { class: 'card now' });
  const queuePane = h('div', { class: 'pbody' });
  const sheet = h('div', { class: 'sheet' },
    h('div', { class: 'xbar' }, h('h2', {}, guild.name), h('button', { class: 'btn', onclick: () => closeSheet() }, 'Close')),
    h('div', { class: 'stage' }, nowCard, h('section', { class: 'card panel' }, queuePane)));
  let seekEl, curEl, dseek, dcur;

  async function act(action, body = {}) {
    try { const r = await api('POST', `/api/guilds/${gid}/player/${action}`, body); apply(r.state); return r.state; }
    catch (e) { toast(e.message, true); }
  }
  function apply(s) {
    if (s.guildId !== gid) return;
    st = s; at = Date.now();
    if (seeking || dragFrom !== null) { stale = true; return; }
    paint();
    if (st.current?.id !== lastCur) { lastCur = st.current?.id; clearTimeout(timer); timer = setTimeout(loadHistory, 1800); }
  }
  async function loadHistory() {
    try { history = (await api('GET', `/api/guilds/${gid}/history`)).tracks; paintTiles(); } catch { /* keep what we have */ }
  }
  const pos = () => (st.current ? Math.min(st.current.duration, st.position + (st.paused ? 0 : Date.now() - at)) : 0);
  const ctl = (icon, title, fn, cls = '', on, badge) => h('button', { class: `ib ${cls}${on ? ' on' : ''}`, title, disabled: !can || !st.active, onclick: fn }, ic(icon), badge && h('span', { class: 'badge' }, badge));
  const toggleMute = () => { if (st.volume > 0) { prevVol = st.volume; act('volume', { volume: 0 }); } else act('volume', { volume: prevVol || 50 }); };
  const nextLoop = () => ({ off: 'track', track: 'queue', queue: 'off' }[st.repeat || 'off']);
  function mkSeek(cls) {
    const c = st.current;
    const el = h('input', { class: cls, type: 'range', min: '0', max: String(c?.duration || 1), value: '0', disabled: !can || !c || c.stream || !c.seekable });
    el.addEventListener('input', () => { seeking = true; range(el); (cls === 'dseek' ? dcur : curEl) && ((cls === 'dseek' ? dcur : curEl).textContent = fmt(+el.value)); });
    el.addEventListener('change', async () => { await act('seek', { position: +el.value }); seeking = false; if (stale) { stale = false; paint(); } });
    return el;
  }

  // ----- docked mini player (always visible on this page) -----
  function paintDock() {
    const c = st.current;
    dseek = mkSeek('dseek'); dcur = h('span');
    dock.replaceChildren(dseek, h('div', { class: 'drow' },
      h('div', { class: 'dinfo', onclick: () => openSheet() },
        c?.artwork ? h('img', { class: 'th', src: c.artwork, alt: '' }) : h('div', { class: 'th' }, ic('note')),
        h('div', { class: 'grow' }, h('b', { class: 'trunc' }, c ? c.title : 'Nothing playing'),
          h('span', { class: 'muted small trunc', style: 'display:block' }, c ? `${c.author}${c.requester ? ` · ${c.requester}` : ''}` : 'Join a voice channel and pick a song to start'))),
      h('div', { class: 'dctl' },
        ctl('shuffle', 'Shuffle', () => act('shuffle')), ctl('prev', 'Previous', () => act('previous')),
        ctl(st.paused ? 'play' : 'pause', st.paused ? 'Resume (space)' : 'Pause (space)', () => act(st.paused ? 'resume' : 'pause'), 'big'),
        ctl('next', 'Skip (N)', () => act('skip')),
        ctl('loop', `Loop: ${st.repeat || 'off'} — click for ${nextLoop()}`, () => act('loop', { mode: nextLoop() }), '', st.repeat && st.repeat !== 'off', st.repeat === 'track' ? '1' : st.repeat === 'queue' ? '∞' : null)),
      h('div', { class: 'dright' },
        h('button', { class: 'ib', title: 'Mute (M)', disabled: !can || !st.active, onclick: toggleMute }, ic(st.volume === 0 ? 'mute' : st.volume > 50 ? 'volup' : 'voldown')),
        h('button', { class: 'ib', title: 'Queue', onclick: () => openSheet() }, ic('queue'), st.queueTotal ? h('span', { class: 'badge' }, String(st.queueTotal)) : null))));
  }

  // ----- tiles: recently played / search results -----
  const tile = (t) => {
    const cur = st.active && st.current && st.current.uri === t.uri;
    return h('div', { class: `tile${cur ? ' cur' : ''}`, onclick: () => play(t.uri || `${t.author} ${t.title}`) },
      h('div', { class: `cover${t.artwork ? '' : ' ph'}` }, t.artwork ? h('img', { class: 't', src: t.artwork, loading: 'lazy', alt: '' }) : ic('note'),
        h('button', { class: 'fav', title: 'Add to playlist', onclick: (e) => { e.stopPropagation(); pickPlaylist(t); } }, ic('heart')),
        h('div', { class: 'go' }, cur ? eq(st.paused) : ic('play'))),
      h('b', { class: 'trunc' }, t.title), h('span', { class: 'a trunc' }, t.author));
  };
  function paintTiles() {
    if (found) {
      tilesBox.replaceChildren(
        h('div', { class: 'hd' }, h('h2', {}, 'Results'), h('button', { class: 'btn sm', onclick: () => { found = null; input.value = ''; paintTiles(); } }, 'Back')),
        found.playlist && h('div', { class: 'row card', style: 'margin-bottom:18px;padding:12px 16px' }, h('span', { class: 'chip' }, 'Playlist'), h('b', { class: 'grow trunc' }, found.playlist.title),
          h('span', { class: 'small muted' }, `${found.playlist.count} tracks`), h('button', { class: 'btn sm primary', onclick: () => play(found.query) }, 'Queue all')),
        found.tracks.length ? h('div', { class: 'tiles' }, found.tracks.map(tile)) : empty('cross', 'No results.'));
    } else {
      tilesBox.replaceChildren(h('div', { class: 'hd' }, h('h2', {}, 'Recently played')),
        history.length ? h('div', { class: 'tiles' }, history.map(tile)) : empty('note', 'Nothing has played here yet. Search for a song above to get started.'));
    }
  }
  function paintNext() {
    const q = (st.queue || []).slice(0, 6);
    nextBox.replaceChildren(q.length && [h('div', { class: 'hd' }, h('h2', { style: 'font-size:20px' }, 'Up next'), h('button', { class: 'btn sm', onclick: () => openSheet() }, 'Open queue')),
      q.map((t, i) => trackRow(t, h('span', { class: 'ix' }, String(i + 1)), can ? h('div', { class: 'acts' }, h('button', { class: 'ib', title: 'Play now', onclick: () => act('jump', { index: i }) }, ic('play'))) : null))]);
  }

  // ----- expanded player (sheet) -----
  function paintNow() {
    const c = st.current, live = c?.stream;
    seekEl = mkSeek(''); curEl = h('span', {}, '0:00');
    const volEl = range(h('input', { type: 'range', min: '0', max: '100', value: String(st.volume ?? 80), disabled: !can || !st.active }));
    volEl.addEventListener('input', () => range(volEl));
    volEl.addEventListener('change', () => act('volume', { volume: +volEl.value }));
    nowCard.replaceChildren(
      c?.artwork && h('img', { class: 'bg', src: c.artwork, alt: '' }),
      h('div', { class: 'in' },
        h('div', { class: 'chips' },
          st.active ? h('span', { class: 'chip ok' }, eq(st.paused), st.paused ? 'Paused' : 'Playing') : h('span', { class: 'chip' }, 'Idle'),
          c && h('span', { class: 'chip' }, c.source), st.active && h('span', { class: 'chip' }, `${st.listeners} listening`), st.voiceChannelName && h('span', { class: 'chip' }, st.voiceChannelName)),
        h('div', { class: 'hero' },
          c?.artwork ? h('img', { class: `art${st.paused ? '' : ' spin'}`, src: c.artwork, alt: '' }) : h('div', { class: 'art ph' }, ic('mascot')),
          h('div', { class: 'grow' }, h('h2', {}, c ? c.title : 'Nothing playing'), h('div', { class: 'muted', style: 'margin-top:6px' }, c ? c.author : 'Pick something from Recently played or search above.'),
            c?.requester && h('div', { class: 'small muted', style: 'margin-top:10px' }, `Requested by ${c.requester}`))),
        h('div', { class: 'bar' }, curEl, live ? h('div', { class: 'grow', style: 'text-align:center' }, h('span', { class: 'chip warn' }, 'LIVE')) : seekEl, h('span', {}, c && !live ? fmt(c.duration) : '')),
        h('div', { class: 'ctl' },
          ctl('shuffle', 'Shuffle', () => act('shuffle')), ctl('prev', 'Previous', () => act('previous')),
          ctl(st.paused ? 'play' : 'pause', 'Play / pause', () => act(st.paused ? 'resume' : 'pause'), 'big'),
          ctl('next', 'Skip', () => act('skip')), ctl('stop', 'Stop and leave', () => act('stop')),
          ctl('loop', `Loop: ${st.repeat || 'off'}`, () => act('loop', { mode: nextLoop() }), '', st.repeat && st.repeat !== 'off', st.repeat === 'track' ? '1' : st.repeat === 'queue' ? '∞' : null)),
        h('div', { class: 'opts' },
          h('div', { class: 'vol' }, h('button', { class: 'ib', title: 'Mute (M)', disabled: !can || !st.active, onclick: toggleMute }, ic(st.volume === 0 ? 'mute' : st.volume > 50 ? 'volup' : 'voldown')),
            volEl, h('span', { class: 'small muted', style: 'width:38px' }, st.active ? `${st.volume}%` : '')),
          h('div', { class: 'pills' },
            h('button', { class: `pill${st.autoplay ? ' on' : ''}`, disabled: !can || !st.active, onclick: () => act('autoplay') }, 'Autoplay'),
            FILTERS.map(([v, l]) => h('button', { class: `pill${(st.filter || 'off') === v ? ' on' : ''}`, disabled: !can || !st.active, onclick: () => act('filter', { type: v }) }, l)))),
        !can && h('div', { class: 'small muted', style: 'margin-top:16px' }, 'A DJ role is required to control playback on this server.'),
        h('div', { class: 'kbd' }, h('b', {}, 'Space'), ' play/pause  ', h('b', {}, 'N'), ' skip  ', h('b', {}, '←'), h('b', {}, '→'), ' seek 10s  ', h('b', {}, 'M'), ' mute  ', h('b', {}, 'Esc'), ' close')));
    tickProgress();
  }
  const trackRow = (t, lead, acts, cls = '') => h('div', { class: `trk ${cls}` }, lead, h('img', { class: 'th', src: t.artwork || '/assets/emojis/note.png', alt: '', loading: 'lazy' }),
    h('div', { class: 'tx' }, h('b', { class: 'trunc' }, t.title), h('span', { class: 'small muted trunc', style: 'display:block' }, [t.author, t.source].filter(Boolean).join(' · '))),
    h('span', { class: 'small muted' }, t.stream ? 'LIVE' : fmt(t.duration)), acts);
  function paintQueue() {
    const q = st.queue || [];
    queuePane.replaceChildren(
      h('div', { class: 'qhead' }, h('h2', { class: 'grow' }, 'Queue', h('span', { class: 'small muted', style: 'margin-left:10px;font-weight:400' }, st.active ? `${st.queueTotal} tracks · ${total(st.queueMs)}` : '')),
        h('button', { class: 'btn sm', disabled: !can || q.length < 2, onclick: () => act('shuffle') }, 'Shuffle'),
        h('button', { class: 'btn sm danger', disabled: !can || !q.length, onclick: () => act('clear') }, 'Clear'),
        h('button', { class: 'btn sm', disabled: !st.current, title: 'Save the queue as a playlist', onclick: async () => {
          const name = await askName('Save queue as playlist'); if (!name) return;
          try { await api('POST', '/api/playlists', { name, fromGuildId: gid }); toast(`Saved “${name}”`); } catch (e) { toast(e.message, true); }
        } }, 'Save')),
      st.current && trackRow(st.current, h('span', { class: 'ix' }, eq(st.paused)), null, 'cur'),
      q.length ? [q.map((t, i) => {
        const row = trackRow(t, [h('span', { class: 'grab', title: 'Drag to reorder' }, svg('grip')), h('span', { class: 'ix' }, String(i + 1))],
          h('div', { class: 'acts' },
            can && h('button', { class: 'ib', title: 'Play now', onclick: () => act('jump', { index: i }) }, ic('play')),
            h('button', { class: 'ib', title: 'Add to playlist', onclick: () => pickPlaylist(t) }, ic('heart')),
            can && h('button', { class: 'ib', title: 'Remove', onclick: () => act('remove', { index: i, id: t.id }) }, ic('trash'))));
        if (can) {
          row.draggable = true;
          row.addEventListener('dragstart', (e) => { dragFrom = i; row.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
          row.addEventListener('dragend', () => { dragFrom = null; row.classList.remove('drag'); if (stale) { stale = false; paint(); } });
          row.addEventListener('dragover', (e) => { if (dragFrom !== null) { e.preventDefault(); row.classList.add('over'); } });
          row.addEventListener('dragleave', () => row.classList.remove('over'));
          row.addEventListener('drop', (e) => {
            e.preventDefault(); row.classList.remove('over');
            const from = dragFrom; dragFrom = null;
            if (from !== null && from !== i) act('move', { from, to: i, id: q[from].id }); else if (stale) { stale = false; paint(); }
          });
        }
        return row;
      }), st.queueTotal > q.length && h('div', { class: 'small muted', style: 'padding:10px' }, `+ ${st.queueTotal - q.length} more`)]
        : !st.current && empty('queue', 'The queue is empty.'));
  }
  const openSheet = () => { sheetOpen = true; sheet.classList.add('open'); document.body.style.overflow = 'hidden'; paintNow(); paintQueue(); };
  const closeSheet = () => { sheetOpen = false; sheet.classList.remove('open'); document.body.style.overflow = ''; };
  function paint() { paintDock(); paintTiles(); paintNext(); vcSel.style.display = st.active ? 'none' : ''; if (sheetOpen) { paintNow(); paintQueue(); } tickProgress(); }

  function tickProgress() {
    const c = st.current;
    if (!c || seeking || c.stream) return;
    const p = pos();
    if (dseek) { dseek.value = String(p); range(dseek); }
    if (seekEl && sheetOpen) { seekEl.value = String(p); range(seekEl); curEl.textContent = fmt(p); }
  }
  const ticker = setInterval(tickProgress, 500);

  async function play(query, next = false) {
    if (!st.active && !vcSel.value) return toast('Pick a voice channel (or join one on Discord) first.', true);
    const r = await act('play', { query, next, voiceChannelId: vcSel.value || undefined });
    if (r) toast(next ? 'Will play next' : 'Added to the queue');
  }
  async function search() {
    const q = input.value.trim(); if (!q) { found = null; return paintTiles(); }
    tilesBox.replaceChildren(h('div', { class: 'hd' }, h('h2', {}, 'Searching…')), h('div', { class: 'tiles' }, Array.from({ length: 6 }, () => h('div', { class: 'skel', style: 'height:240px' }))));
    try { const r = await api('GET', `/api/search?q=${encodeURIComponent(q)}&guildId=${gid}`); found = { ...r, query: q }; paintTiles(); }
    catch (e) { found = null; paintTiles(); toast(e.message, true); }
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && search());

  const onKey = (e) => {
    if (e.key === 'Escape' && sheetOpen) return closeSheet();
    if (!can || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(document.activeElement?.tagName) || !st.active) return;
    const seekBy = (d) => st.current && !st.current.stream && act('seek', { position: Math.max(0, Math.min(st.current.duration, pos() + d)) });
    if (e.code === 'Space') { e.preventDefault(); act(st.paused ? 'resume' : 'pause'); }
    else if (e.key === 'n' || e.key === 'N') act('skip');
    else if (e.key === 'ArrowRight') seekBy(10000);
    else if (e.key === 'ArrowLeft') seekBy(-10000);
    else if (e.key === 'm' || e.key === 'M') toggleMute();
  };
  document.addEventListener('keydown', onKey);

  main.replaceChildren(
    h('div', { class: 'sbar' }, h('div', { class: 'sbox' }, svg('search'), input), vcSel),
    tilesBox, nextBox);
  document.body.append(dock, sheet);
  paint();

  const view = { gid, onState: apply, destroy: () => { clearInterval(ticker); clearTimeout(timer); document.removeEventListener('keydown', onKey); dock.remove(); sheet.remove(); document.body.style.overflow = ''; } };
  socket().emit('watch', gid, (a) => a?.ok && apply(a.state));
  return view;
}

async function pickPlaylist(track) {
  let lists;
  try { lists = (await api('GET', '/api/playlists')).playlists; } catch (e) { return toast(e.message, true); }
  const add = async (id, close) => {
    try { await api('POST', `/api/playlists/${id}/tracks`, { track }); toast('Added to playlist'); close(); } catch (e) { toast(e.message, true); }
  };
  const close = modal('Add to playlist',
    lists.length ? lists.map((l) => h('button', { class: 'btn', style: 'width:100%;margin-bottom:8px;justify-content:space-between', onclick: () => add(l.id, close) }, h('span', { class: 'trunc' }, l.name), h('span', { class: 'muted small' }, `${l.count} tracks`))) : h('div', { class: 'muted', style: 'margin-bottom:14px' }, 'You have no playlists yet.'),
    h('button', { class: 'btn primary', onclick: async () => {
      const name = await askName('New playlist'); if (!name) return;
      try { const { playlist } = await api('POST', '/api/playlists', { name }); await add(playlist.id, close); } catch (e) { toast(e.message, true); }
    } }, 'New playlist'));
}

// ---------- settings ----------
async function settingsPage(main, tok, gid) {
  const d = await api('GET', `/api/guilds/${gid}`);
  if (tok !== S.tok) return;
  const { guild, access, settings: s } = d;
  document.getElementById('gname').textContent = guild.name;
  const ro = !access.manage, prem = !!d.premium?.premium;
  const sel = (list, none, val) => { const e = h('select', { disabled: ro }, h('option', { value: '' }, none), list.map((x) => h('option', { value: x.id }, x.name))); e.value = val || ''; return e; };
  const pre = h('input', { class: 'input', maxlength: '5', value: s.prefix, disabled: ro });
  const vol = range(h('input', { type: 'range', min: '1', max: '100', value: String(s.defaultVolume), disabled: ro }));
  const volOut = h('b', {}, `${s.defaultVolume}%`);
  vol.addEventListener('input', () => { range(vol); volOut.textContent = `${vol.value}%`; });
  const maxQ = h('input', { class: 'input', type: 'number', min: '10', max: '1000', value: String(s.maxQueue), disabled: ro });
  const dj = sel(guild.roles, 'Everyone can control playback', s.djRoleId);
  const ch = sel(guild.text, 'The channel where /play was used', s.announceChannelId);
  const v247 = sel(guild.voice, 'Choose a voice channel', s.vc247);
  const tog = (key, label, desc, locked) => {
    const i = h('input', { type: 'checkbox', checked: s[key], disabled: ro || locked });
    return { key, i, el: h('div', { class: 'tog' }, h('div', {}, h('div', { class: 'lbl' }, label), h('div', { class: 'small muted' }, desc)), h('label', { class: 'sw' }, i, h('span'))) };
  };
  const t = [tog('announceNowPlaying', 'Now-playing card', 'Post a live card in the text channel whenever a track starts.'),
    tog('autoplayDefault', 'Autoplay by default', 'Keep similar songs coming when the queue runs out.'),
    tog('leaveOnEmpty', 'Leave empty voice channels', 'Disconnect a minute after the last listener leaves.')];
  const t247 = tog('twentyFourSeven', 'Stay connected 24/7', prem ? 'The bot stays in the channel below and never leaves.' : 'Premium only. Use /premium plans to see how to unlock it.', !prem);
  if (!prem) v247.disabled = true;
  const read = () => {
    const b = { prefix: pre.value.trim(), defaultVolume: +vol.value, maxQueue: +maxQ.value, djRoleId: dj.value || null, announceChannelId: ch.value || null, vc247: v247.value || null };
    [...t, t247].forEach((x) => { b[x.key] = x.i.checked; });
    return b;
  };
  let initial = JSON.stringify(read());
  const bar = h('div', { class: 'savebar' }, h('span', {}, 'You have unsaved changes'),
    h('button', { class: 'btn sm', onclick: () => route() }, 'Reset'),
    h('button', { class: 'btn primary sm', onclick: async () => {
      try { await api('PUT', `/api/guilds/${gid}/settings`, read()); initial = JSON.stringify(read()); bar.classList.remove('show'); toast('Settings saved'); } catch (e) { toast(e.message, true); }
    } }, 'Save changes'));
  const check = () => bar.classList.toggle('show', !ro && JSON.stringify(read()) !== initial);
  const wrap = h('div', { class: 'sgrid' },
    h('section', { class: 'card' }, h('h2', {}, ic('eq'), 'General'),
      h('div', { class: 'field' }, h('label', {}, 'Command prefix'), pre, h('span', { class: 'small muted' }, 'Not case sensitive. Slash commands always work.')),
      h('div', { class: 'field' }, h('label', {}, 'Default volume ', volOut), vol),
      h('div', { class: 'field', style: 'margin:0' }, h('label', {}, 'Maximum queue size'), maxQ)),
    h('section', { class: 'card' }, h('h2', {}, ic('lock'), 'Access & channels'),
      h('div', { class: 'field' }, h('label', {}, 'DJ role'), dj, h('span', { class: 'small muted' }, 'Others can still add songs but cannot skip, stop or edit the queue.')),
      h('div', { class: 'field', style: 'margin:0' }, h('label', {}, 'Announcement channel'), ch)),
    h('section', { class: 'card' }, h('h2', {}, ic('note'), 'Behaviour'), t.map((x) => x.el)),
    h('section', { class: 'card' }, h('h2', {}, ic('crown'), '24/7 mode', h('span', { class: `chip ${prem ? 'ok' : ''}` }, prem ? 'Premium active' : 'Premium')),
      t247.el, h('div', { class: 'field', style: 'margin:14px 0 0' }, h('label', {}, 'Voice channel'), v247)));
  wrap.addEventListener('input', check); wrap.addEventListener('change', check);
  main.replaceChildren(
    pageHead('Settings', guild.name, guildIcon(guild)),
    ro && h('div', { class: 'card small muted', style: 'margin-bottom:18px;max-width:1000px' }, 'You need the Manage Server permission to change these.'),
    wrap, bar);
}

// ---------- playlists ----------
async function playlistsPage(main, tok, id) {
  const [{ playlists: lists, limits }, { guilds }] = await Promise.all([api('GET', '/api/playlists'), api('GET', '/api/guilds')]);
  if (tok !== S.tok) return;
  const cover = (src) => h('div', { class: 'cover' }, src ? h('img', { class: 'c', src, alt: '' }) : ic('queue'));
  const newCard = h('button', { class: 'card pcard', disabled: lists.length >= limits.lists, style: 'text-align:center', onclick: async () => {
    const name = await askName('New playlist'); if (!name) return;
    try { const { playlist } = await api('POST', '/api/playlists', { name }); location.hash = `#/playlists/${playlist.id}`; } catch (e) { toast(e.message, true); }
  } }, h('div', { class: 'cover', style: 'background:var(--p2);box-shadow:none' }, svg('plus')), h('b', {}, 'New playlist'), h('div', { class: 'small muted' }, `${lists.length} / ${limits.lists}`));
  const detail = h('div', { class: 'pdetail' });
  main.replaceChildren(
    pageHead('Playlists', 'Saved to your Discord account and usable in any server — the same ones as /playlist and /favourite.'),
    h('div', { class: 'pgrid' }, newCard, lists.map((l) => h('a', { class: `card pcard${l.id === id ? ' on' : ''}`, href: `#/playlists/${l.id}` }, cover(l.cover),
      h('b', { class: 'trunc', style: 'display:block' }, l.name), h('div', { class: 'small muted' }, `${l.system ? 'Favourites · ' : ''}${l.count} tracks`)))),
    detail);
  if (!id) return void (lists.length ? 0 : detail.replaceChildren(empty('mascot', 'No playlists yet. Create one, or save a queue from the player.')));

  async function loadDetail() {
    let pl;
    try { pl = (await api('GET', `/api/playlists/${id}`)).playlist; } catch (e) { return detail.replaceChildren(h('div', { class: 'card' }, empty('warn', e.message))); }
    const botGuilds = guilds.filter((g) => g.botIn);
    const gSel = h('select', {}, botGuilds.map((g) => h('option', { value: g.id }, g.name)));
    const vSel = h('select', {}, h('option', { value: '' }, 'My current voice channel'));
    const shuf = h('input', { type: 'checkbox' });
    gSel.addEventListener('change', async () => {
      vSel.replaceChildren(h('option', { value: '' }, 'My current voice channel'));
      try { (await api('GET', `/api/guilds/${gSel.value}`)).guild.voice.forEach((v) => vSel.append(h('option', { value: v.id }, v.name))); } catch { /* ignore */ }
    });
    if (botGuilds.length) gSel.dispatchEvent(new Event('change'));
    const ms = pl.tracks.reduce((a, x) => a + (x.stream ? 0 : x.duration), 0);
    detail.replaceChildren(h('div', { class: 'card' },
      h('div', { class: 'phead' }, cover(pl.tracks[0]?.artwork), h('div', { class: 'grow' }, h('h1', { class: 'trunc' }, pl.name), h('div', { class: 'muted' }, `${pl.tracks.length} / ${limits.tracks} tracks · ${total(ms)}`)),
        !pl.system && h('button', { class: 'btn sm', onclick: async () => { const n = await askName('Rename playlist', pl.name); if (!n) return; try { await api('PATCH', `/api/playlists/${id}`, { name: n }); route(); } catch (e) { toast(e.message, true); } } }, 'Rename'),
        !pl.system && h('button', { class: 'btn sm danger', onclick: async () => { if (!confirm(`Delete “${pl.name}”?`)) return; try { await api('DELETE', `/api/playlists/${id}`); location.hash = '#/playlists'; } catch (e) { toast(e.message, true); } } }, 'Delete')),
      botGuilds.length ? h('div', { class: 'field' }, h('label', {}, 'Play in'), h('div', { class: 'row' }, gSel, vSel),
        h('div', { class: 'row' }, h('label', { class: 'row small muted' }, shuf, 'Shuffle'), h('div', { class: 'grow' }),
          h('button', { class: 'btn primary', disabled: !pl.tracks.length, onclick: async () => {
            try { await api('POST', `/api/playlists/${id}/play`, { guildId: gSel.value, voiceChannelId: vSel.value || undefined, shuffle: shuf.checked }); toast('Queued'); location.hash = `#/g/${gSel.value}`; } catch (e) { toast(e.message, true); }
          } }, 'Play'))) : null,
      pl.tracks.length ? pl.tracks.map((t, i) => h('div', { class: 'trk' }, h('span', { class: 'ix' }, String(i + 1)),
        h('img', { class: 'th', src: t.artwork || '/assets/emojis/note.png', alt: '', loading: 'lazy' }),
        h('div', { class: 'tx' }, h('b', { class: 'trunc' }, t.title), h('span', { class: 'small muted trunc', style: 'display:block' }, `${t.author} · ${t.source}`)),
        h('span', { class: 'small muted' }, t.stream ? 'LIVE' : fmt(t.duration)),
        h('div', { class: 'acts' }, h('button', { class: 'ib', title: 'Remove', onclick: async () => { try { await api('DELETE', `/api/playlists/${id}/tracks/${i}?id=${encodeURIComponent(t.encoded)}`); loadDetail(); } catch (e) { toast(e.message, true); } } }, ic('trash')))))
        : empty('note', 'Empty. Use the heart button on any track to add it here.')));
  }
  await loadDetail();
}

// ---------- boot ----------
function loginScreen() {
  const err = new URLSearchParams(location.search).get('error');
  const msg = { denied: 'Login was cancelled.', state: 'Login expired, please try again.', oauth: 'Discord login failed, please try again.' }[err];
  const feat = (icon, t, d) => h('div', { class: 'card feat' }, ic(icon), h('b', {}, t), h('span', { class: 'muted small' }, d));
  root.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'box' },
    h('img', { class: 'logo', src: '/assets/emojis/mascot.png', alt: '' }), h('h1', {}, `${S.bot} Dashboard`),
    h('p', { class: 'lead' }, 'Control the music in your servers from the browser — live player, queue, playlists and settings.'),
    msg && h('p', { style: 'color:var(--danger);margin-bottom:18px' }, msg),
    h('a', { class: 'btn primary lg', href: '/auth/login' }, 'Log in with Discord'),
    h('div', { class: 'feats' },
      feat('play', 'Live player', 'Play, pause, seek and skip in real time.'), feat('queue', 'Queue & playlists', 'Drag to reorder, save and replay anywhere.'),
      feat('eq', 'Filters', 'Bassboost, nightcore and more in a click.'), feat('crown', 'Per-server settings', 'DJ role, prefix, 24/7 mode and more.')))));
}
async function boot() {
  setTheme(getTheme());
  setLayout(getLayout());
  try { const c = await (await fetch('/api/config')).json(); S.bot = c.botName || S.bot; S.maint = c.maintenance; document.title = `${S.bot} Dashboard`; } catch { /* keep default */ }
  try { S.me = (await api('GET', '/api/me')).user; } catch { S.me = null; }
  if (!S.me) return loginScreen();
  socket();
  route();
}
boot();
})();
