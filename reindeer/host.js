// REINDEER RACES · host screen (the shared laptop / TV)
import { Track } from './track.js';
import { Runner, pointsFor, raceLength, UNITS, unpack } from './run.js';
import { AudioKit } from '../js/audio.js';
import { initNet, isConfigured } from '../js/net.js';
import { THEMES, themeById, drawAvatar } from '../js/themes.js';
import { firebaseConfig, customAudio } from '../config.js';

const TOTAL = 6, SAVE_KEY = 'reindeer-save', ROOMS_KEY = 'reindeer-rooms', ABORT = Symbol('abort');
const qs = new URLSearchParams(location.search), $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const clockOf = r => r === TOTAL ? 'Midnight' : `11:${54 + r} PM`;
const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

let stage, audio, net = null, code = '', players = new Map(), scores = new Map();
let phase = 'lobby', race = 0, paused = false, menuOpen = false, joinOpen = true, runId = 0, clock = 0, advance = false, state = {}, stamp = 0, botSeq = 0;
let R = null;   // the race being run: { len, t, run: Map(id -> {x, v, cur, stumble, seen, place, time, tapped, bot}) , order: [] }
const waiters = new Set();

// ── pause-aware clock ───────────────────────────────────────
function wait(sec) { const id = runId; return new Promise((res, rej) => waiters.add({ t: sec, res, rej, id })); }
function tick(dt) { clock += dt; for (const w of [...waiters]) { if (w.id !== runId) { waiters.delete(w); w.rej(ABORT); continue; } w.t -= dt; if (w.t <= 0) { waiters.delete(w); w.res(); } } }
async function waitUntil(fn, max = 60) { const end = clock + max; while (!fn() && clock < end) await wait(0.05); }

// ── network ─────────────────────────────────────────────────
const path = p => `rooms/${code}/${p}`;
function pushState(x = {}) { state = { ...state, ...x, game: 'reindeer', stamp: ++stamp }; if (net) net.set(path('state'), state).catch(console.warn); }
function pushScores() { if (!net) return; const o = {}; for (const [id, s] of scores) { const p = players.get(id); if (p) o[id] = { n: p.name, s: s.score, r: s.rank, d: s.delta, l: s.last, p: s.place }; } net.set(path('scores'), o).catch(console.warn); }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ code, race, ts: Date.now(), scores: [...scores] })); } catch {} }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && Date.now() - s.ts < 8 * 3600e3 ? s : null; } catch { return null; } }
const blank = () => ({ score: 0, rank: 0, delta: 0, last: 0, place: 0 });

// ── players ─────────────────────────────────────────────────
function addPlayer(id, d, bot = false) {
  const th = themeById(d.theme), p = { id, name: String(d.name || 'Racer').slice(0, 16), theme: d.theme, color: th.c1 === '#ffffff' || th.c1 === '#dff3ff' ? th.c2 : th.c1, bot, canvas: document.createElement('canvas'), url: '' };
  p.canvas.width = p.canvas.height = 160; const paint = img => { drawAvatar(p.canvas, { name: p.name, theme: p.theme, img }); p.url = p.canvas.toDataURL('image/png'); }; paint(null);
  if (typeof d.photo === 'string' && d.photo.startsWith('data:image/') && d.photo.length < 90000) { const im = new Image(); im.onload = () => { paint(im); refresh(); }; im.src = d.photo; }
  players.set(id, p); if (!scores.has(id)) scores.set(id, blank()); return p;
}
function removePlayer(id) { players.delete(id); scores.delete(id); if (R) { R.run.delete(id); R.order = R.order.filter(x => x !== id); } }
function dropPlayer(id) { const p = players.get(id); if (!p) return; removePlayer(id); if (!p.bot && net) net.remove(path('players/' + id)).catch(console.warn); if (race) { rank(); pushScores(); } refresh(); }
function syncPlayers(val) {
  val = val || {};
  for (const id of Object.keys(val)) { const d = val[id]; if (!d || !d.name) continue; const sig = d.name + '|' + d.theme + '|' + (d.photo ? d.photo.length : 0), old = players.get(id);
    if (!old) { addPlayer(id, d).sig = sig; if (audio.ctx) audio.pop(); } else if (old.sig !== sig) addPlayer(id, d).sig = sig; }
  for (const [id, p] of [...players]) if (!p.bot && !val[id]) removePlayer(id);
  if (race) { rank(); pushScores(); } refresh();
}
const BOTS = ['Cometeer', 'Glitz', 'Tinsel', 'Fizz', 'Boomer', 'Frosty', 'Confetti', 'Jingles', 'Sparkler', 'Nutmeg', 'Bubbly', 'Twirl', 'Cocoa', 'Popper', 'Snowball', 'Disco', 'Ginger', 'Bolt', 'Streamer', 'Mittens'];
function addBot() { const i = botSeq++; addPlayer('bot' + i, { name: BOTS[i % BOTS.length] + (i >= BOTS.length ? ' ' + (i + 1) : ''), theme: THEMES[(i * 5 + 2) % THEMES.length].id }, true); refresh(); }
const face = p => { const i = new Image(); i.src = p.url; i.alt = ''; return i; };
function refresh() {
  const box = $('lobbyPlayers'); box.replaceChildren(); for (const p of players.values()) { const c = el('div', 'chip'); c.append(face(p), el('span', '', p.name)); box.append(c); }
  $('startBtn').disabled = !players.size; $('startBtn').textContent = players.size ? `Start the races (${players.size} racer${players.size > 1 ? 's' : ''})` : 'Waiting for racers…';
  const inRace = ['ready', 'pick', 'finish'].includes(phase);
  if (phase !== 'final') { stage.setHerd([...players.values()].filter(p => !inRace || !R || R.run.has(p.id))); if (!inRace || !stage.track.children.length) stage.buildTrack(R ? R.len : raceLength(1, TOTAL)); }
  if (menuOpen) renderMenu();
}
function rank(track = false) {
  const list = [...scores].filter(([id]) => players.has(id)).sort((a, b) => b[1].score - a[1].score || players.get(a[0]).name.localeCompare(players.get(b[0]).name)); let r = 0, last = null;
  list.forEach(([, s], i) => { if (s.score !== last) { r = i + 1; last = s.score; } if (track) s.delta = s.rank ? s.rank - r : 0; s.rank = r; }); return list;
}

// ── flow ────────────────────────────────────────────────────
function hideAll() { for (const id of ['lobby', 'how', 'house', 'announce', 'result', 'hud', 'count']) show(id, false); $('confetti').replaceChildren(); }
function confetti(n = 110) { const c = $('confetti'), cols = ['#ffd166', '#ff4d8d', '#7dffb0', '#4cc9f0', '#ffffff']; c.replaceChildren(); for (let i = 0; i < n; i++) { const e = el('i'); e.style.left = Math.random() * 100 + 'vw'; e.style.background = cols[i % 5]; e.style.animationDuration = 2.5 + Math.random() * 3.5 + 's'; e.style.animationDelay = Math.random() * 2 + 's'; c.append(e); } }

async function howTo() { phase = 'intro'; hideAll(); show('how'); stage.setView('lobby'); pushState({ phase: 'intro' }); advance = false; await waitUntil(() => advance, 22); }

async function playRace(r) {
  race = r; const final = r === TOTAL, len = raceLength(r, TOTAL); phase = 'announce'; hideAll(); show('hud');
  R = { len, t: 0, run: new Map(), order: [], live: false, endAt: null }; stage.resetHerd(); stage.setHerd([...players.values()]); stage.buildTrack(len); stage.setView('grid'); stage.setClock(54 + r); stage.fireRate = final ? 1.2 : 0.25;
  for (const p of players.values()) R.run.set(p.id, { x: 0, v: 0, cur: 0, stumble: false, seen: 0, place: 0, time: 0, moved: false, bot: p.bot ? { r: new Runner(), tps: 5.6 + Math.random() * 3, next: 0.2 + Math.random() * 0.3, mood: 0 } : null });
  $('hudRound').textContent = final ? 'Midnight Final' : `Race ${r} of ${TOTAL - 1}`; $('hudClock').textContent = '🕛 ' + clockOf(r); $('hudMsg').textContent = ''; $('ranks').replaceChildren(); $('barIn').replaceChildren();
  pushState({ phase: 'announce', race: r, total: TOTAL, final, done: null, paused: false });
  show('announce'); const a = $('annText'); a.textContent = final ? 'Midnight Final' : `Race ${r}`; a.classList.toggle('final', final); a.style.animation = 'none'; void a.offsetWidth; a.style.animation = ''; $('annSub').textContent = final ? 'Every place is worth double!' : `${clockOf(r)} · ${len} strides`;
  let said = false; audio.announceRound(r, TOTAL).then(() => { said = true; }); const t0 = clock; await waitUntil(() => said && clock - t0 > 2.4, 14); show('announce', false);

  // countdown
  phase = 'ready'; pushState({ phase: 'ready' }); show('count');
  for (const n of [3, 2, 1]) { $('count').className = ''; $('count').replaceChildren(el('span', '', n)); audio.tick(false); audio.thud(); await wait(1); }
  $('count').className = 'go'; $('count').replaceChildren(el('span', '', 'GO!')); audio.tick(true); audio.fanfare();

  // race
  const off = net ? net.on(path('picks/' + r), v => { if (!v || phase !== 'pick') return; for (const id of Object.keys(v)) { const q = R.run.get(id), n = Number(v[id]); if (!q || q.bot || !(n >= 0) || n === q.raw) continue; q.raw = n; const u = unpack(n); q.v = u.v; if (u.stumble && !q.stumble) audio.thud(); q.stumble = u.stumble; q.seen = R.t; if (u.v > 0.05) q.moved = true; } }) : null;
  phase = 'pick'; R.live = true; pushState({ phase: 'pick' }); stage.setView('race');
  for (const p of players.values()) { const i = face(p); i.dataset.id = p.id; $('barIn').append(i); }
  await wait(0.9); show('count', false);
  await waitUntil(() => R.endAt != null && R.t >= R.endAt, 90);
  R.live = false; phase = 'finish'; $('hudMsg').textContent = ''; if (off) off(); for (const q of R.run.values()) { q.v = 0; q.stumble = false; }

  // places: finishers in order, then everyone else by distance
  const rest = [...R.run].filter(([, q]) => !q.place).sort((a, b) => b[1].x - a[1].x); for (const [id, q] of rest) { R.order.push(id); q.place = R.order.length; }
  for (const s of scores.values()) { s.last = 0; s.place = 0; }
  R.order.forEach((id, i) => { const s = scores.get(id), q = R.run.get(id); if (!s) return; s.place = i + 1; s.last = q.moved ? pointsFor(i + 1, final, R.order.length) : 0; s.score += s.last; });
  rank(true); pushScores(); save(); pushState({ phase: 'finish' });
  const win = players.get(R.order[0]), res = $('result'); res.replaceChildren(el('b', '', win ? `${win.name} wins!` : 'Race over!')); const nx = R.order.slice(1, 3).map((id, i) => `${ord(i + 2)}: ${players.get(id)?.name}`); if (nx.length) res.append(document.createTextNode(nx.join('  ·  ')));
  res.classList.remove('mid'); show('result'); stage.setView('finish'); stage.fireRate = 2; audio.applause(r * 3); confetti(70); await wait(5); show('result', false);
}

function renderList(title, sub, final) {
  const list = rank(), box = $('houseList'); box.replaceChildren(); $('houseTitle').textContent = title; $('houseSub').textContent = sub; show('house'); show('houseBtns', false);
  const wrapH = $('house').clientHeight - $('house').querySelector('.house-head').offsetHeight - (final ? 150 : 70), cols = list.length > 20 ? 3 : list.length > 10 ? 2 : 1, per = Math.ceil(list.length / cols), rh = Math.max(18, Math.min(60, Math.floor((wrapH - 24) / Math.max(1, per) / 1.14)));
  box.style.setProperty('--rh', rh + 'px'); box.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`; box.style.gridTemplateRows = `repeat(${per}, auto)`; box.parentElement.classList.toggle('wide', cols > 1);
  for (const [id, s] of list) { const p = players.get(id), row = el('div', 'row' + (s.rank === 1 ? ' first' : '')), d = s.delta; row.append(el('span', 'rk', s.rank), face(p), el('span', 'nm', p.name), el('span', 'gain', s.last ? '+' + s.last : ''), el('span', 'dl ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'same'), d > 0 ? `▲ +${d}` : d < 0 ? `▼ ${d}` : '–'), el('span', 'sc', s.score)); box.append(row); }
  const dur = 1.6 + list.length * 0.12; box.animate([{ transform: `translateY(${$('house').clientHeight}px)` }, { transform: 'translateY(0)' }], { duration: dur * 1000, easing: 'cubic-bezier(.25,.6,.25,1)', fill: 'both' }); return dur;
}
async function standings(r) { phase = 'standings'; hideAll(); pushState({ phase: 'standings' }); const dur = renderList('Standings', r === TOTAL - 1 ? 'The Midnight Final is next' : `After race ${r}`, false); audio.sleigh(4); advance = false; await wait(dur); await waitUntil(() => advance, 5); show('house', false); }
async function finale() {
  phase = 'final'; hideAll(); const list = rank(), top = list.slice(0, 3).map(e => e[0]); stage.podium(top); stage.fireRate = 3.2; stage.setClock(60); pushState({ phase: 'final' }); pushScores();
  show('announce'); const a = $('annText'); a.textContent = 'Happy New Year!'; a.classList.add('final'); a.style.animation = 'none'; void a.offsetWidth; a.style.animation = ''; $('annSub').textContent = ''; audio.fanfare(); audio.applause(99, { amazed: true }); confetti(160); await wait(3.6); show('announce', false);
  const champs = list.filter(([, s]) => s.rank === 1).map(([id]) => players.get(id).name), res = $('result'); res.replaceChildren(el('b', '', champs.length > 1 ? `It's a tie!` : `${champs[0]} is the champion!`), document.createTextNode(champs.length > 1 ? champs.join(' & ') : `${list[0]?.[1].score ?? 0} points`)); res.classList.add('mid'); show('result'); advance = false; await waitUntil(() => advance, 9); show('result', false);
  renderList('Final Standings', 'Race to Midnight', true); show('houseBtns'); try { localStorage.removeItem(SAVE_KEY); } catch {}
}
async function run(from) { if (from === 1) await howTo(); for (let r = from; r <= TOTAL; r++) { await playRace(r); if (r < TOTAL) await standings(r); } await finale(); }
function startGame(from = 1) {
  if (!players.size) return; audio.unlock(); joinOpen = false; runId++; waiters.clear(); paused = false; hideAll();
  if (from === 1) { for (const s of scores.values()) Object.assign(s, blank()); if (net) net.remove(path('picks')); pushScores(); }
  pushState({ joinOpen: false, paused: false, done: null }); run(from).catch(e => { if (e !== ABORT) console.error(e); });
}
function toLobby() {
  runId++; paused = false; race = 0; R = null; phase = 'lobby'; joinOpen = true; audio.hush(); audio.setPaused(false); try { localStorage.removeItem(SAVE_KEY); } catch {}
  for (const s of scores.values()) Object.assign(s, blank()); if (net) { net.remove(path('scores')); net.remove(path('picks')); }
  stage.resetHerd(); stage.setView('lobby'); stage.fireRate = 0.5; stage.setClock(54); hideAll(); show('lobby'); show('resumeBtn', false); show('pausedTag', false); refresh(); pushState({ phase: 'lobby', race: 0, joinOpen: true, paused: false, done: null });
}
function ask(text, yes) { return new Promise(res => { $('askText').textContent = text; $('askYes').textContent = yes; show('ask'); const f = v => { show('ask', false); res(v); }; $('askYes').onclick = () => f(true); $('askNo').onclick = () => f(false); }); }
async function endGame() { if (!await ask('End the game and erase every player photo?', 'End game')) return; try { localStorage.removeItem(SAVE_KEY); } catch {} if (net) { try { await net.remove(`rooms/${code}`); } catch {} } location.href = location.pathname; }

// ── menu ────────────────────────────────────────────────────
const joinUrl = () => { const u = new URL('play.html', location.href); u.search = '?room=' + code + (net && net.kind === 'local' ? '&local=1' : ''); return u.href; };
function renderMenu() {
  const box = $('mPlayers'); box.replaceChildren(); for (const p of players.values()) { const row = el('div', 'mp'), b = el('button', '', 'Drop'), nm = el('div', 'nm', p.name); b.onclick = async () => { if (await ask(`Drop ${p.name} from the game?`, 'Drop racer')) dropPlayer(p.id); }; nm.append(el('div', 'info', `${scores.get(p.id)?.score ?? 0} pts${p.bot ? ' · bot' : ''}`)); row.append(face(p), nm, b); box.append(row); }
  $('mJoin').checked = joinOpen; $('mJoin').disabled = !net; $('mJoinInfo').textContent = net ? (joinOpen ? `Open: room ${code}. New racers start in the next race.` : 'Closed while the game is running') : 'Phones need Firebase'; $('mMute').textContent = audio.muted ? '🔇 Sound: off' : '🔊 Sound: on';
}
function openMenu(on) { menuOpen = on; show('menu', on); if (on) renderMenu(); if (phase !== 'lobby') { paused = on; audio.setPaused(on); show('pausedTag', false); pushState({ paused: on }); } }
function drawQR(text) { const c = $('qr'), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 260, 260); if (typeof window.qrcode !== 'function') return; const q = window.qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), s = Math.floor(260 / (n + 2)), o = Math.floor((260 - n * s) / 2); g.fillStyle = '#1b1440'; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect(o + k * s, o + r * s, s, s); }

// ── race simulation ─────────────────────────────────────────
let hudT = 0, hoofT = 0;
function simulate(dt) {
  R.t += dt; let lead = 0; for (const q of R.run.values()) lead = Math.max(lead, q.x); let moving = 0;
  for (const [id, q] of R.run) {
    if (q.bot) { const b = q.bot; b.mood -= dt; if (b.mood <= 0) { b.mood = 1 + Math.random() * 2.5; b.now = b.tps + (Math.random() - 0.5) * 2.4; } b.next -= dt; while (b.next <= 0) { b.r.tap(); b.next += 1 / Math.max(2, b.now); } q.v = b.r.step(dt); const st = b.r.stumble > 0; if (st && !q.stumble) audio.thud(); q.stumble = st; q.moved = true; }
    else if (R.t - q.seen > 1.2) { q.v *= Math.exp(-dt * 3); q.stumble = false; }        // phone went quiet: slow to a stop
    const goal = q.place ? 0.35 : q.v; q.cur += (goal - q.cur) * Math.min(1, dt * 5); if (q.place && q.x > R.len + 6 + q.place * 0.2) q.cur = 0;
    const help = 1 + 0.1 * Math.min(1, (lead - q.x) / 25), step = q.cur * UNITS * (q.place ? 1 : help) * dt, before = q.x; q.x += step; moving += q.cur;
    if (!q.place && q.x >= R.len) { q.time = R.t - dt + dt * (R.len - before) / Math.max(1e-6, step); q.cross = true; }
  }
  const crossed = [...R.run].filter(([, q]) => q.cross).sort((a, b) => a[1].time - b[1].time);
  if (crossed.length) { for (const [id, q] of crossed) { q.cross = false; R.order.push(id); q.place = R.order.length; if (q.place <= 3) { stage.firework(); audio.land(); } }
    pushState({ done: Object.fromEntries(R.order.map((id, i) => [id, i + 1])) }); }
  const n = R.run.size, need = Math.min(3, n); if (R.endAt == null) { if (R.order.length >= n) R.endAt = R.t + 1.2; else if (R.order.length >= need) R.endAt = R.t + 9; else if (R.t > 75) R.endAt = R.t; } else if (R.order.length >= n) R.endAt = Math.min(R.endAt, R.t + 1.2);
  hoofT -= dt * Math.min(3, moving); if (hoofT <= 0 && moving > 0.2) { hoofT = 0.34; audio.burst(0.05, { freq: 320 + Math.random() * 180, q: 1.6, gain: 0.16 }); if (Math.random() < 0.3) audio.tone(2637, { dur: 0.06, gain: 0.02 }); }
  hudT -= dt; if (hudT <= 0) { hudT = 0.2; const live = [...R.run].sort((a, b) => (a[1].place || 99) - (b[1].place || 99) || b[1].x - a[1].x); const box = $('ranks'); box.replaceChildren(); live.slice(0, 6).forEach(([id, q], i) => { const p = players.get(id); if (!p) return; const e = el('div', 'rk1' + (i ? '' : ' first')); e.append(el('i', '', i + 1), face(p), el('span', '', p.name), el('em', '', q.place ? '🏁' : q.stumble ? '💫' : '')); box.append(e); });
    for (const im of $('barIn').children) { const q = R.run.get(im.dataset.id); if (q) im.style.left = Math.min(100, q.x / R.len * 100) + '%'; else im.remove(); } const left = R.endAt != null && R.order.length < n ? Math.max(0, Math.ceil(R.endAt - R.t)) : 0; $('hudMsg').textContent = left ? `Race ends in ${left}` : ''; }
}
let last = performance.now();
function step(dt) {
  tick(dt); if (R && R.live) simulate(dt);
  else if (R && phase === 'finish') for (const q of R.run.values()) { q.cur *= Math.exp(-dt * 3); q.x += q.cur * UNITS * dt; }
  if (R && phase !== 'final') { let lid = null, lx = 0.5; for (const [id, q] of R.run) if (q.x > lx && !(R.order.length && id !== R.order[0])) { lx = q.x; lid = id; } for (const [id, q] of R.run) stage.setDeer(id, q.x, q.cur, q.stumble, id === lid); }
}
function frame(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!paused) step(dt); try { stage.update(paused ? 0 : dt); } catch (e) { if (!frame.bad) { frame.bad = true; console.error('render error', e); } } requestAnimationFrame(frame); }

// ── boot ────────────────────────────────────────────────────
async function boot() {
  const clips = { rounds: Object.fromEntries([1, 2, 3, 4, 5].map(n => [n, '../' + customAudio.rounds[n]])), finalRound: '../' + customAudio.finalRound, applause: customAudio.applause.map(x => '../' + x), amazed: customAudio.amazed ? '../' + customAudio.amazed : '' };
  audio = new AudioKit(clips); $('blurb').textContent = 'Tap your phone to gallop. Five races count down to the Midnight Final. 1 to 20 racers.';
  try { await Promise.race([document.fonts.load('100px Limelight'), new Promise(r => setTimeout(r, 1500))]); } catch {}
  if (qs.has('no3d')) stage = new Proxy({ track: { children: [1] } }, { get: (t, k) => t[k] ?? (() => {}), set: () => true });
  else try { stage = new Track($('stage')); } catch (e) { console.error(e); show('fatal'); $('fatal').textContent = 'This browser could not start 3D graphics (WebGL). Try Chrome or Edge on the host laptop.'; return; }
  stage.onBoom = () => { if (!audio.ctx || paused) return; audio.burst(0.5, { freq: 120, q: 0.6, gain: 0.16, type: 'lowpass' }); audio.burst(0.7, { freq: 5200, q: 0.7, gain: 0.03, at: 0.12 }); };
  try { net = await initNet(firebaseConfig, { local: qs.has('local') }); } catch (e) { console.error(e); net = null; $('demoNote').textContent = 'Could not reach Firebase, so bots are racing. Check your connection and refresh.'; }
  const saved = net ? loadSave() : null;
  if (net) {
    const AZ = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let mine = []; try { mine = JSON.parse(localStorage.getItem(ROOMS_KEY)) || []; } catch {}
    if (saved && await net.get(`rooms/${saved.code}/host`).catch(() => null) === net.uid) code = saved.code;
    else { for (let i = 0; i < 8; i++) { code = Array.from({ length: 4 }, () => AZ[Math.floor(Math.random() * AZ.length)]).join(''); if (!await net.get(`rooms/${code}/createdAt`).catch(() => null)) break; } await net.set(`rooms/${code}`, { host: net.uid, createdAt: Date.now() }); }
    for (const o of mine) if (o !== code) net.remove('rooms/' + o).catch(() => {}); try { localStorage.setItem(ROOMS_KEY, JSON.stringify([code])); } catch {}
    $('roomCode').textContent = code; $('joinUrl').textContent = joinUrl(); drawQR(joinUrl()); pushState({ phase: 'lobby', race: 0, total: TOTAL, joinOpen: true, paused: false, done: null }); 
  } else { show('joinBox', false); if (!$('demoNote').textContent && !isConfigured(firebaseConfig)) $('demoNote').textContent = 'Demo mode: bots are racing until Firebase is set up.'; show('demoNote', !!$('demoNote').textContent); }
  const bots = qs.has('bots') ? Math.min(40, parseInt(qs.get('bots')) || 0) : net ? 0 : 8; for (let i = 0; i < bots; i++) addBot();
  refresh(); requestAnimationFrame(frame);
  if (net) { net.on(path('players'), syncPlayers);
    if (saved && saved.code === code && saved.race < TOTAL) { for (const [id, s] of saved.scores) scores.set(id, s); const b = $('resumeBtn'); b.textContent = `Resume at ${saved.race + 1 === TOTAL ? 'the final' : 'race ' + (saved.race + 1)}`; show('resumeBtn'); b.onclick = () => { for (const id of [...scores.keys()]) if (!players.has(id)) scores.delete(id); startGame(saved.race + 1); }; } }
  $('startBtn').onclick = () => startGame(1); $('howNext').onclick = () => { advance = true; }; $('againBtn').onclick = toLobby; $('endBtn').onclick = endGame; $('mResume').onclick = () => openMenu(false); $('mEnd').onclick = endGame; $('mBot').onclick = addBot;
  $('mMute').onclick = () => { audio.setMuted(!audio.muted); renderMenu(); }; $('mJoin').onchange = e => { joinOpen = e.target.checked; pushState({ joinOpen }); renderMenu(); };
  $('mReset').onclick = async () => { if (await ask('Reset the game? Scores go back to 0 and everyone returns to the lobby.', 'Reset')) { menuOpen = false; show('menu', false); toLobby(); } };
  window.addEventListener('keydown', e => { if (!$('ask').classList.contains('hidden')) { if (e.key === 'Escape') $('askNo').click(); return; } if (e.key === 'Escape') { e.preventDefault(); openMenu(!menuOpen); } else if (!menuOpen && phase !== 'lobby' && [' ', 'Enter', 'ArrowRight'].includes(e.key) && document.activeElement?.tagName !== 'BUTTON') advance = true; });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.__race = { get phase() { return phase; }, get race() { return race; }, get R() { return R; }, players, scores, skip: s => { if (!paused) for (let i = 0; i < s * 30; i++) step(1 / 30); } };
}
boot();
