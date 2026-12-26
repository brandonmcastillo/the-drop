// THE DROP: Holiday Edition · host screen (the shared laptop / TV)
import { Stage } from './board.js';
import { roundLayout, DropSim, pointsFor } from './physics.js';
import { AudioKit } from './audio.js';
import { initNet, isConfigured } from './net.js';
import { THEMES, drawAvatar } from './themes.js';
import { firebaseConfig, settings, customAudio } from '../config.js';

const TOTAL = settings.rounds, HALF = Math.ceil(TOTAL / 2), PICK_S = settings.pickSeconds, STOP_S = settings.stopSeconds;
const SAVE_KEY = 'the-drop-save', ABORT = Symbol('abort');
const qs = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let stage, audio, net = null, code = '';
const players = new Map();   // id -> {id,name,photo,theme,bot,canvas,url,turns}
const scores = new Map();    // id -> {score,rank,prev,delta,last,pick}
let L = roundLayout(1, TOTAL), sim = null, holding = true, armT = 0, armX = L.slots / 2, armTarget = null;
let round = 0, phase = 'lobby', paused = false, menuOpen = false, runId = 0, clock = 0, timerEnd = null, joinOpen = true, advance = false;
let picks = new Map(), role = null, stopFlag = false, queue = [], state = {}, stamp = 0, botSeq = 0;
const waiters = new Set();

// ── game clock (pause-aware, abortable) ─────────────────────
function wait(sec) { const id = runId; return new Promise((res, rej) => waiters.add({ t: sec, res, rej, id })); }
function tickWaiters(dt) {
  clock += dt;
  for (const w of [...waiters]) {
    if (w.id !== runId) { waiters.delete(w); w.rej(ABORT); continue; }
    w.t -= dt; if (w.t <= 0) { waiters.delete(w); w.res(); }
  }
}
async function waitUntil(fn, max = 60) { const end = clock + max; while (!fn() && clock < end) await wait(0.05); }
async function countdown(sec, check) {
  timerEnd = clock + sec; let shown = -1; const T = $('hudTimer');
  try {
    while (clock < timerEnd) {
      await wait(0.08);
      const c = check && check();
      if (c === 'now') break;
      if (typeof c === 'number' && timerEnd - clock > c) { timerEnd = clock + c; pushState({ timeLeft: c }); }
      const left = Math.max(0, Math.ceil(timerEnd - clock));
      if (left !== shown) { shown = left; T.textContent = left; T.classList.toggle('urgent', left <= 5); if (left <= 5 && left > 0) audio.tick(left === 1); }
    }
  } finally { timerEnd = null; T.textContent = ''; T.classList.remove('urgent'); }
}

// ── network state ───────────────────────────────────────────
const path = p => `rooms/${code}/${p}`;
function pushState(extra = {}) { state = { ...state, ...extra, stamp: ++stamp }; if (net) net.set(path('state'), state).catch(console.warn); }
function pushScores() {
  if (!net) return; const o = {};
  for (const [id, s] of scores) { const p = players.get(id); if (p) o[id] = { n: p.name, s: s.score, r: s.rank, d: s.delta, l: s.last, p: s.pick ?? -1 }; }
  net.set(path('scores'), o).catch(console.warn);
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ code, round, ts: Date.now(), scores: [...scores], queue, turns: [...players].map(([id, p]) => [id, p.turns]) })); } catch {} }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && Date.now() - s.ts < 8 * 3600e3 ? s : null; } catch { return null; } }

// ── players ─────────────────────────────────────────────────
function addPlayer(id, d, bot = false) {
  const p = { id, name: String(d.name || 'Player').slice(0, 16), theme: d.theme, photo: null, bot, turns: 0, canvas: document.createElement('canvas'), url: '' };
  p.canvas.width = p.canvas.height = 160;
  const paint = img => { drawAvatar(p.canvas, { name: p.name, theme: p.theme, img }); p.url = p.canvas.toDataURL('image/png'); };
  paint(null);
  if (typeof d.photo === 'string' && d.photo.startsWith('data:image/') && d.photo.length < 90000) { const im = new Image(); im.onload = () => { paint(im); renderPlayers(); }; im.src = d.photo; }
  players.set(id, p);
  if (!scores.has(id)) scores.set(id, { score: 0, rank: 0, prev: 0, delta: 0, last: 0, pick: -1 });
  return p;
}
function dropPlayer(id) {
  const p = players.get(id); if (!p) return;
  players.delete(id); scores.delete(id); picks.delete(id);
  if (!p.bot && net) net.remove(path('players/' + id)).catch(console.warn);
  if (round > 0) { rank(false); pushScores(); }
  renderPlayers();
}
function syncPlayers(val) {
  val = val || {};
  for (const id of Object.keys(val)) {
    const d = val[id]; if (!d || !d.name) continue;
    const sig = d.name + '|' + d.theme + '|' + (d.photo ? d.photo.length : 0), old = players.get(id);
    if (!old) { addPlayer(id, d).sig = sig; if (audio.ctx) audio.pop(); }
    else if (old.sig !== sig) { const turns = old.turns; addPlayer(id, d).sig = sig; players.get(id).turns = turns; }   // profile edited in the Workshop
  }
  for (const [id, p] of [...players]) if (!p.bot && !val[id]) { players.delete(id); scores.delete(id); picks.delete(id); }
  if (round > 0) { rank(false); pushScores(); }
  renderPlayers();
}
const BOT_NAMES = ['Jingle', 'Tinsel', 'Holly', 'Frosty', 'Cocoa', 'Comet', 'Pepper', 'Sugarplum', 'Blitzen', 'Mittens', 'Nutmeg', 'Twinkle', 'Cupid', 'Snowball', 'Ginger', 'Dasher', 'Icicle', 'Merry', 'Noel', 'Vixen'];
function addBot() { const i = botSeq++; addPlayer('bot' + i, { name: BOT_NAMES[i % BOT_NAMES.length] + (i >= BOT_NAMES.length ? ' ' + (i + 1) : ''), theme: THEMES[i % THEMES.length].id }, true); renderPlayers(); }

function avatarImg(p) { const i = new Image(); i.src = p.url; i.alt = ''; return i; }
function renderPlayers() {
  const lp = $('lobbyPlayers'); lp.replaceChildren();
  for (const p of players.values()) { const c = el('div', 'chip'); c.append(avatarImg(p), el('span', '', p.name)); lp.append(c); }
  $('startBtn').disabled = players.size < 1;
  $('startBtn').textContent = players.size ? `Start the game (${players.size} player${players.size > 1 ? 's' : ''})` : 'Waiting for players…';
  const hp = $('hudPlayers'); hp.replaceChildren();
  for (const p of players.values()) {
    const c = el('div', 'hp' + (picks.has(p.id) ? ' picked' : '') + (role && role.id === p.id ? ' role' : ''));
    if (role && role.id === p.id) c.dataset.role = role.title;
    c.append(avatarImg(p), el('span', '', p.name)); hp.append(c);
  }
  if (menuOpen) renderMenu();
}

// ── scoring ─────────────────────────────────────────────────
function rank(trackDelta = true) {
  const list = [...scores].filter(([id]) => players.has(id)).sort((a, b) => b[1].score - a[1].score || players.get(a[0]).name.localeCompare(players.get(b[0]).name));
  let r = 0, lastScore = null;
  list.forEach(([, s], i) => {
    if (s.score !== lastScore) { r = i + 1; lastScore = s.score; }
    if (trackDelta) { s.prev = s.rank; s.delta = s.prev ? s.prev - r : 0; }
    s.rank = r;
  });
  return list;
}

// ── roles: everyone gets a turn before anyone repeats ──────
function nextRole(mode) {
  queue = queue.filter(id => players.has(id));
  if (!queue.length) queue = shuffle([...players.keys()]);
  const id = queue.shift(), p = players.get(id); p.turns++;
  return { id, name: p.name, mode, title: mode === 'aim' ? 'The House' : 'The Dropper' };
}

// ── screens ─────────────────────────────────────────────────
function hideAll() { for (const id of ['lobby', 'book', 'twist', 'house', 'announce', 'result', 'hud']) show(id, false); }
function setMsg(t) { $('hudMsg').textContent = t; }

const PAGES = [
  ['🌨️', 'Once upon a snowy night…', 'High above the North Pole, Santa held one last shiny ornament over his great workshop wall. Where it would land, nobody knew. So the elves made a game of it, and they called it The Drop.'],
  ['📱', 'Pick your spot', 'Each round, look at your phone and choose the slot where you think the ornament will land. You have 20 seconds. Tapped the wrong one? Tap another before the clock runs out. No pick means no points.'],
  ['🎅', 'The Dropper', 'Every round, one player becomes The Dropper. Once all the picks are in, Santa\'s arm glides back and forth, and The Dropper has 10 seconds to tap and let the ornament go.'],
  ['⭐', 'Winning points', 'A direct hit earns 5 points. One slot away earns 4, then 3, then 2, then 1. Share a slot with a friend and you both score. The wall grows taller every round, so the drop gets wilder.'],
  ['🏠', 'The House', 'Halfway through, a twist arrives and The House takes over. The standings are kept in The House too. Whoever sits on top wins the night. Good luck, and happy holidays!'],
];
async function storybook() {
  phase = 'book'; pushState({ phase: 'book' }); hideAll(); show('book'); stage.setView('overview');
  for (let i = 0; i < PAGES.length; i++) {
    const [art, title, text] = PAGES[i];
    $('bookArt').textContent = art; $('bookTitle').textContent = title; $('bookText').textContent = text; $('bookNum').textContent = `${i + 1} of ${PAGES.length}`;
    $('bookNext').textContent = i === PAGES.length - 1 ? 'Begin! ➜' : 'Turn the page ➜';
    const pg = document.querySelector('.page.right'); pg.classList.remove('flip'); void pg.offsetWidth; pg.classList.add('flip');
    advance = false; let spoken = false; audio.story(`${title}. ${text}`, i).then(() => { spoken = true; });
    const t0 = clock; await waitUntil(() => advance || (spoken && clock - t0 > 6) || advance === 'skip', 40);
    audio.hush(); if (advance === 'skip') break;
  }
  show('book', false);
}

async function announce(r) {
  const final = r === TOTAL; hideAll(); show('hud'); show('announce');
  const t = $('annText'); t.textContent = final ? 'Final Round!' : `Round ${r}`; t.classList.toggle('final', final);
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  $('annSub').textContent = `${role.title}: ${role.name}`;
  let said = false; audio.announceRound(r, TOTAL).then(() => { said = true; });
  const t0 = clock; await waitUntil(() => said && clock - t0 > 2.2, 14);
  show('announce', false);
}

async function playRound(r) {
  round = r; L = roundLayout(r, TOTAL); sim = null; holding = true; armTarget = null; stopFlag = false; picks = new Map();
  stage.buildBoard(L); stage.setView('overview'); show('result', false);
  phase = 'announce'; show('hudPlayers'); const mode = r > HALF ? 'aim' : 'tap'; role = nextRole(mode);
  $('hudRound').textContent = r === TOTAL ? 'Final round' : `Round ${r} of ${TOTAL}`; setMsg(''); renderPlayers();
  pushState({ phase: 'announce', round: r, total: TOTAL, slots: L.slots, role: { id: role.id, name: role.name, mode }, result: null, paused: false });
  await announce(r);

  // 1) everyone picks a landing slot (the Dropper / House too)
  phase = 'pick'; setMsg('Pick your landing slot on your phone!');
  const botAt = new Map([...players.values()].filter(p => p.bot).map(p => [p.id, clock + 1 + Math.random() * (PICK_S - 6)]));
  const off = net ? net.on(path('picks/' + r), v => {
    if (phase !== 'pick' || !v) return;
    for (const id of Object.keys(v)) { const s = v[id]; if (players.has(id) && Number.isInteger(s) && s >= 0 && s < L.slots) picks.set(id, s); }
    renderPlayers();
  }) : null;
  pushState({ phase: 'pick', timeLeft: PICK_S });
  let allIn = false;
  await countdown(PICK_S, () => {
    for (const [id, at] of botAt) if (clock >= at && players.has(id)) { picks.set(id, Math.floor(Math.random() * L.slots)); botAt.delete(id); renderPlayers(); }
    if (!allIn && players.size && [...players.keys()].every(id => picks.has(id))) { allIn = true; setMsg('All picks are in! Locking…'); return 3; }
  });
  phase = 'locked'; if (off) off();

  // 2) the Dropper taps to stop the arm, or The House steers it
  stage.setView('top'); phase = 'stop';
  setMsg(mode === 'aim' ? `${role.name} is The House. Steering Santa's hand…` : `${role.name}, stop Santa's arm!`);
  const rp = players.get(role.id), botAct = rp && rp.bot ? clock + 1.5 + Math.random() * (STOP_S - 3) : null;
  const off2 = net ? net.on(path((mode === 'aim' ? 'aim/' : 'stop/') + r), v => {
    if (phase !== 'stop' || !v || v.pid !== role.id) return;
    if (mode === 'aim') { const x = Number(v.x); if (x >= 0 && x <= 1) armTarget = 0.55 + x * (L.slots - 1.1); }
    else stopFlag = true;
  }) : null;
  pushState({ phase: 'stop', timeLeft: STOP_S });
  await countdown(STOP_S, () => {
    if (botAct && clock >= botAct) { if (mode === 'aim') { if (armTarget == null) armTarget = 0.55 + Math.random() * (L.slots - 1.1); } else stopFlag = true; }
    if (stopFlag || !players.has(role.id) && mode === 'tap' && timerEnd - clock < STOP_S - 3) return 'now';
  });
  if (off2) off2();

  // 3) the drop
  phase = 'drop'; holding = false; setMsg(''); stage.releaseArm(); audio.release();
  sim = new DropSim(L, armX); stage.setView('follow');
  pushState({ phase: 'drop' });
  await waitUntil(() => sim.done, 60);
  const slot = sim.slot; audio.land(); stage.highlightSlot(slot);

  // 4) reveal + score
  phase = 'reveal'; show('hudPlayers', false);
  const entries = [], bull = [], near = [];
  for (const [id, p] of players) {
    const s = scores.get(id), pk = picks.has(id) ? picks.get(id) : -1, pts = pointsFor(pk, slot);
    s.last = pts; s.pick = pk; s.score += pts;
    if (pk >= 0) entries.push({ slot: pk, canvas: p.canvas, points: pts });
    if (pts === 5) bull.push(p.name); else if (pts > 0) near.push([pts, p.name]);
  }
  rank(true); pushScores(); save();
  stage.showAvatars(entries); stage.setView('bottom');
  const res = $('result'); res.replaceChildren(el('b', '', `Slot ${slot + 1}!`));
  if (bull.length) res.append(document.createTextNode(`Direct hit: ${bull.join(', ')} (+5)`));
  else if (near.length) { near.sort((a, b) => b[0] - a[0]); const top = near.filter(n => n[0] === near[0][0]); res.append(document.createTextNode(`Closest: ${top.map(n => n[1]).join(', ')} (+${near[0][0]})`)); }
  else res.append(document.createTextNode('Nobody was close. Brrr!'));
  show('result');
  pushState({ phase: 'reveal', result: { slot } });
  await wait(0.5); audio.applause(r);
  await wait(7.5);
  show('result', false); show('hudPlayers');
}

function renderHouse(sub, final) {
  const list = rank(false), box = $('houseList'); box.replaceChildren(); $('houseSub').textContent = sub;
  const wrapH = $('house').clientHeight - $('house').querySelector('.house-head').offsetHeight - (final ? 150 : 70);
  const cols = list.length > 20 ? 3 : list.length > 10 ? 2 : 1, per = Math.ceil(list.length / cols);   // big groups split into columns so nobody is cut off
  const rh = Math.max(18, Math.min(64, Math.floor((wrapH - 24) / Math.max(1, per) / 1.14)));
  box.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`; box.style.gridTemplateRows = `repeat(${per}, auto)`; box.parentElement.classList.toggle('wide', cols > 1);
  box.style.setProperty('--rh', rh + 'px');
  for (const [id, s] of list) {
    const p = players.get(id), row = el('div', 'row'); row.dataset.rank = s.rank;
    const d = s.delta, dl = el('span', 'dl ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'same'), d > 0 ? `▲ +${d}` : d < 0 ? `▼ ${d}` : '–');
    row.append(el('span', 'rk', s.rank), avatarImg(p), el('span', 'nm', p.name), dl, el('span', 'sc', s.score)); box.append(row);
  }
  const dur = 2.5 + list.length * 0.4, from = $('house').clientHeight;
  box.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], { duration: dur * 1000, easing: 'cubic-bezier(.25,.6,.25,1)', fill: 'both' });
  return dur;
}
async function checkIn() {
  phase = 'checkin'; hideAll(); show('house'); show('houseBtns', false); $('confetti').replaceChildren();
  pushState({ phase: 'checkin' });
  const dur = renderHouse('Halfway check-in', false);
  audio.sleigh(4); await wait(dur); audio.applause(40);
  advance = false; await waitUntil(() => advance, 8);
  // the twist
  phase = 'twist'; hideAll(); show('twist'); pushState({ phase: 'twist' });
  audio.fanfare(); let said = false; audio.twist('Plot twist! The House takes over.').then(() => { said = true; });
  advance = false; const t0 = clock; await waitUntil(() => advance || (said && clock - t0 > 9), 16);
  audio.hush(); show('twist', false);
}
async function finale() {
  phase = 'final'; hideAll(); show('house'); show('houseBtns', false); $('confetti').replaceChildren();
  pushState({ phase: 'final' });
  const dur = renderHouse('Final standings', true);
  audio.sleigh(8); await wait(dur + 0.3);
  document.querySelectorAll('#houseList .row').forEach(r => { if (r.dataset.rank === '1') r.classList.add('first'); });
  audio.fanfare(); audio.applause(99, { amazed: true });
  const cf = $('confetti'), cols = ['#ffd166', '#e63946', '#2dd47a', '#4cc9f0', '#ffffff'];
  for (let i = 0; i < 110; i++) { const c = el('i'); c.style.left = Math.random() * 100 + 'vw'; c.style.background = cols[i % 5]; c.style.animationDuration = 2.5 + Math.random() * 3.5 + 's'; c.style.animationDelay = Math.random() * 2.5 + 's'; cf.append(c); }
  show('houseBtns'); try { localStorage.removeItem(SAVE_KEY); } catch {}
}

async function run(fromRound) {
  if (fromRound === 1) await storybook();
  for (let r = fromRound; r <= TOTAL; r++) {
    await playRound(r);
    if (r === HALF && r < TOTAL) await checkIn();
  }
  await finale();
}
function startGame(fromRound = 1) {
  if (!players.size) return;
  audio.unlock(); joinOpen = false; hideAll(); runId++; waiters.clear(); paused = false;
  if (fromRound === 1) { for (const s of scores.values()) Object.assign(s, { score: 0, rank: 0, prev: 0, delta: 0, last: 0, pick: -1 }); for (const p of players.values()) p.turns = 0; queue = []; if (net) { net.remove(path('picks')); net.remove(path('stop')); net.remove(path('aim')); } pushScores(); }
  pushState({ joinOpen: false, paused: false });
  run(fromRound).catch(e => { if (e !== ABORT) { console.error(e); } });
}
function toLobby() {
  runId++; paused = false; sim = null; holding = true; armTarget = null; role = null; round = 0; phase = 'lobby'; picks = new Map(); joinOpen = true; timerEnd = null;
  audio.hush(); audio.setPaused(false); try { localStorage.removeItem(SAVE_KEY); } catch {}
  for (const s of scores.values()) Object.assign(s, { score: 0, rank: 0, prev: 0, delta: 0, last: 0, pick: -1 });
  if (net) { net.remove(path('scores')); net.remove(path('picks')); net.remove(path('stop')); net.remove(path('aim')); }
  L = roundLayout(1, TOTAL); stage.buildBoard(L); stage.setView('overview');
  hideAll(); show('lobby'); show('resumeBtn', false); show('pausedTag', false); renderPlayers();
  pushState({ phase: 'lobby', round: 0, joinOpen: true, paused: false, result: null, role: null });
}
function ask(text, yes = 'Yes') {
  return new Promise(res => {
    $('askText').textContent = text; $('askYes').textContent = yes; show('ask');
    const done = v => { show('ask', false); $('askYes').onclick = $('askNo').onclick = null; res(v); };
    $('askYes').onclick = () => done(true); $('askNo').onclick = () => done(false);
  });
}
async function endGame() {
  if (!await ask('End the game and erase every player photo?', 'End game')) return;
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  if (net) { try { await net.remove(`rooms/${code}`); } catch {} }
  location.href = location.pathname;
}

// ── menu ────────────────────────────────────────────────────
function setPaused(p) {
  paused = p; audio.setPaused(p); show('pausedTag', p && !menuOpen);
  pushState({ paused: p, timeLeft: timerEnd != null ? Math.max(0, Math.round(timerEnd - clock)) : 0 });
}
function renderMenu() {
  const box = $('mPlayers'); box.replaceChildren();
  for (const p of players.values()) {
    const row = el('div', 'mp'), b = el('button', '', 'Drop');
    b.onclick = async () => { if (await ask(`Drop ${p.name} from the game?`, 'Drop player')) dropPlayer(p.id); };
    const nm = el('div', 'nm', p.name); nm.append(el('div', 'info', `${scores.get(p.id)?.score ?? 0} pts · took the drop ${p.turns}×${p.bot ? ' · bot' : ''}`));
    row.append(avatarImg(p), nm, b); box.append(row);
  }
  $('mJoin').checked = joinOpen; $('mJoin').disabled = !net;
  $('mJoinInfo').textContent = net ? (joinOpen ? `Open: room ${code} · ${joinUrl()}` : 'Closed while the game is running') : 'Phones need Firebase (see README)';
  $('mMute').textContent = audio.muted ? '🔇 Sound: off' : '🔊 Sound: on';
}
function openMenu(on) { menuOpen = on; show('menu', on); if (on) renderMenu(); if (phase !== 'lobby') setPaused(on); }
const joinUrl = () => { const u = new URL('play.html', location.href); u.search = '?room=' + code + (net && net.kind === 'local' ? '&local=1' : ''); return u.href; };

function drawQR(text) {
  const c = $('qr'), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (typeof window.qrcode !== 'function') return;
  try { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), s = Math.floor(c.width / (n + 2)), o = Math.floor((c.width - n * s) / 2);
    g.fillStyle = '#0b1830'; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect(o + k * s, o + r * s, s, s); } catch (e) { console.warn(e); }
}

// ── main loop ───────────────────────────────────────────────
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused) {
    tickWaiters(dt);
    if (holding) {
      if (armTarget != null) armX += (armTarget - armX) * (1 - Math.exp(-dt * 9));
      else { armT += dt * (1.15 + round * 0.03); armX = L.slots / 2 + (L.slots / 2 - 0.55) * Math.sin(armT); }
      stage.setArm(armX); stage.setBall(armX, L.armY - 0.5);
    } else if (sim && !sim.done) {
      for (let i = 0; i < 4; i++) sim.step(dt / 4, (k, v) => { if (k >= 0) { stage.pegHit(k); audio.pegHit(v); } else audio.thud(); });
      stage.setBall(sim.x, sim.y, sim.vx, dt);
    }
  }
  try { stage.update(dt); } catch (e) { if (!frame.warned) { frame.warned = true; console.error('render error', e); } }
  requestAnimationFrame(frame);
}

// ── boot ────────────────────────────────────────────────────
async function boot() {
  audio = new AudioKit(customAudio);
  if (qs.has('no3d')) stage = new Proxy({}, { get: () => () => {} });   // test mode: rules and phones only, no board
  else try { stage = new Stage($('stage')); } catch (e) { console.error(e); show('fatal'); $('fatal').textContent = 'This browser could not start 3D graphics (WebGL). Try Chrome or Edge on the host laptop.'; return; }
  stage.buildBoard(L); requestAnimationFrame(frame);
  const local = qs.has('local');
  try { net = await initNet(firebaseConfig, { local }); } catch (e) { console.error(e); net = null; $('demoNote').textContent = /auth\//.test(e.code || '') ? 'Firebase sign-in failed. In the Firebase console open Authentication > Sign-in method and enable Anonymous. Running in demo mode with bots.' : 'Could not reach Firebase. Check config.js and your connection. Running in demo mode with bots.'; show('demoNote'); }
  const saved = net ? loadSave() : null;
  if (net) {
    const AZ = 'ABCDEFGHJKLMNPQRSTUVWXYZ', ROOMS_KEY = 'the-drop-rooms';
    let mine = []; try { mine = JSON.parse(localStorage.getItem(ROOMS_KEY)) || []; } catch {}
    if (saved && await net.get(`rooms/${saved.code}/host`).catch(() => null) === net.uid) code = saved.code;
    else {
      for (let tries = 0; tries < 8; tries++) { code = Array.from({ length: 4 }, () => AZ[Math.floor(Math.random() * AZ.length)]).join(''); if (!await net.get(`rooms/${code}/createdAt`).catch(() => null)) break; }
      await net.set(`rooms/${code}`, { host: net.uid, createdAt: Date.now() });
    }
    // erase any older rooms this laptop hosted, so photos never linger
    for (const old of mine) if (old !== code) net.remove('rooms/' + old).catch(() => {});
    try { localStorage.setItem(ROOMS_KEY, JSON.stringify([code])); } catch {}
    $('roomCode').textContent = code; $('joinUrl').textContent = joinUrl(); drawQR(joinUrl());
    net.on(path('players'), syncPlayers);
    pushState({ phase: 'lobby', round: 0, total: TOTAL, joinOpen: true, paused: false });
    if (saved && saved.code === code && saved.round < TOTAL) {
      for (const [id, s] of saved.scores) scores.set(id, s); queue = saved.queue || [];
      const b = $('resumeBtn'); b.textContent = `Resume at round ${saved.round + 1}`; show('resumeBtn');
      b.onclick = () => { for (const [id, t] of saved.turns || []) if (players.has(id)) players.get(id).turns = t; for (const id of [...scores.keys()]) if (!players.has(id)) scores.delete(id); startGame(saved.round + 1); };
    }
  } else {
    show('joinBox', false);
    if (!$('demoNote').textContent) $('demoNote').textContent = isConfigured(firebaseConfig) ? '' : 'Demo mode: Firebase is not set up yet, so elf bots are playing. Add your config to config.js (see README) and phones can join.';
    show('demoNote', !!$('demoNote').textContent);
  }
  const bots = qs.has('bots') ? Math.min(40, parseInt(qs.get('bots')) || 0) : (net ? 0 : settings.demoBots);
  for (let i = 0; i < bots; i++) addBot();
  renderPlayers();

  $('blurb').textContent = `A party game for 2 to 20. Pick where Santa's ornament will land, score up to 5 points a round, ${TOTAL} rounds.`;
  $('startBtn').onclick = () => startGame(1);
  $('bookNext').onclick = () => { advance = true; }; $('bookSkip').onclick = () => { advance = 'skip'; };
  $('againBtn').onclick = toLobby; $('endBtn').onclick = endGame;
  $('mResume').onclick = () => openMenu(false);
  $('mMute').onclick = () => { audio.setMuted(!audio.muted); renderMenu(); };
  $('mReset').onclick = async () => { if (await ask('Reset the game? Scores go back to 0 and everyone returns to the lobby.', 'Reset')) { menuOpen = false; show('menu', false); toLobby(); } };
  $('mEnd').onclick = endGame;
  $('mJoin').onchange = e => { joinOpen = e.target.checked; pushState({ joinOpen }); renderMenu(); };
  $('mBot').onclick = addBot;
  for (const id of ['twist', 'house']) $(id).addEventListener('click', e => { if (e.target.tagName !== 'BUTTON') advance = true; });
  window.addEventListener('keydown', e => {
    if (!$('ask').classList.contains('hidden')) { if (e.key === 'Escape') $('askNo').click(); return; }
    if (e.key === 'Escape') { e.preventDefault(); openMenu(!menuOpen); }
    else if (!menuOpen && (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && phase !== 'lobby' && document.activeElement?.tagName !== 'BUTTON') { advance = true; }
    else if (!menuOpen && (e.key === ' ' || e.key === 'ArrowRight') && !$('book').classList.contains('hidden')) { e.preventDefault(); advance = true; }
  });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.__drop = { get phase() { return phase; }, get round() { return round; }, players, scores, get sim() { return sim; }, skip: s => { if (paused) return; tickWaiters(s); if (sim && !sim.done && !holding) { for (let i = 0; i < s * 240 && !sim.done; i++) sim.step(1 / 240); stage.setBall(sim.x, sim.y); } } };
}
boot();
