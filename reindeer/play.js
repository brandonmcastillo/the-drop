// REINDEER RACES · phone controller ("The Stable")
import { initNet, isConfigured } from '../js/net.js';
import { THEMES, themeById, drawAvatar } from '../js/themes.js';
import { firebaseConfig } from '../config.js';
import { Runner, pack } from './run.js';

const $ = id => document.getElementById(id), qs = new URLSearchParams(location.search), ME = 'reindeer-me';
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
let net = null, room = '', pid = '', joined = false, state = null, scores = {}, unsub = [], me = { name: '', theme: THEMES[Math.floor(Math.random() * THEMES.length)].id, photo: null }, img = null;
let runner = new Runner(), running = false, runRace = 0, seq = 0, sentAt = 0, sentV = -1, lastT = 0, wasStumble = false;

// ── profile ─────────────────────────────────────────────────
function paint() { const th = themeById(me.theme); drawAvatar($('preview'), { name: $('name').value || me.name || '?', theme: th, img }); drawAvatar($('meAv'), { name: me.name || '?', theme: th, img }); document.documentElement.style.setProperty('--accent', ['#ffffff', '#dff3ff', '#bfe3ff'].includes(th.c1) ? '#3f7fc4' : th.c1); }
function themes() { const b = $('themes'); b.replaceChildren(); for (const t of THEMES) { const x = el('button', 'th' + (t.id === me.theme ? ' on' : '')); x.type = 'button'; x.append(el('b', '', t.emoji), document.createTextNode(t.name)); x.onclick = () => { me.theme = t.id; themes(); paint(); }; b.append(x); } }
$('photo').onchange = e => { const f = e.target.files?.[0]; if (!f) return; const url = URL.createObjectURL(f), im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 160; const m = Math.min(im.width, im.height); c.getContext('2d').drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, 160, 160); me.photo = c.toDataURL('image/jpeg', 0.72); URL.revokeObjectURL(url); img = new Image(); img.onload = paint; img.src = me.photo; }; im.onerror = () => { $('joinErr').textContent = 'That photo could not be read. Try again.'; }; im.src = url; };
$('name').oninput = paint;
const loadMe = () => { try { return JSON.parse(localStorage.getItem(ME)); } catch { return null; } };
async function join() {
  const err = $('joinErr'), name = $('name').value.trim().slice(0, 14), r = $('room').value.trim().toUpperCase(); err.textContent = '';
  if (!net) { err.textContent = 'Not connected yet. Check your signal and refresh.'; return; } if (r.length !== 4) { err.textContent = 'Enter the 4-letter room code from the big screen.'; return; } if (!name) { err.textContent = 'Type your name first.'; return; }
  $('joinBtn').disabled = true;
  try {
    const st = await net.get(`rooms/${r}/state`); if (!st) { err.textContent = 'No game found with that code.'; return; }
    if (st.game !== 'reindeer') { err.textContent = 'That code is for The Drop. Scan the code on the Reindeer Races screen.'; return; }
    const was = await net.get(`rooms/${r}/players/${net.uid}/name`); if (!was && !st.joinOpen) { err.textContent = 'The races already started. Ask the host to open joining from the menu (Esc).'; return; }
    room = r; pid = net.uid; me.name = name; await net.set(`rooms/${room}/players/${pid}`, { name, theme: me.theme, photo: me.photo, at: Date.now() }); try { localStorage.setItem(ME, JSON.stringify({ room, name, theme: me.theme })); } catch {} enter();
  } catch (e) { console.error(e); err.textContent = 'Could not connect. Check your signal and try again.'; } finally { $('joinBtn').disabled = false; }
}
function enter() {
  joined = true; unsub.forEach(u => u()); show('workshop', false); show('game'); show('me'); $('roomTag').textContent = room; paint();
  unsub = [net.on(`rooms/${room}/state`, s => { state = s; render(); }), net.on(`rooms/${room}/scores`, s => { scores = s || {}; mine(); if (state && ['finish', 'standings', 'final'].includes(state.phase)) render(); }), net.on(`rooms/${room}/players/${pid}/name`, n => { if (joined && n == null && state) kicked(); })];
  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && joined) try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {} });
function kicked() { joined = running = false; unsub.forEach(u => u()); unsub = []; try { localStorage.removeItem(ME); } catch {} show('race', false); show('game'); show('editBtn', false); show('me', false); show('paused', false); $('banner').textContent = 'Thanks for racing!'; $('body').replaceChildren(el('div', 'huge', '🎆'), el('div', 'sub', 'The host ended the game or removed you.')); }
function mine() {
  const s = scores[pid], Rk = $('meRank'); $('meScore').textContent = s ? s.s : 0; Rk.replaceChildren(); if (!s || !s.r || !(state && state.race)) { Rk.textContent = me.name; $('meNear').textContent = 'Rank shows after race 1'; return; }
  Rk.append(document.createTextNode(`#${s.r} `)); if (s.d > 0) Rk.append(el('span', 'up', `▲ +${s.d}`)); else if (s.d < 0) Rk.append(el('span', 'down', `▼ ${s.d}`));
  const l = Object.entries(scores).sort((a, b) => a[1].r - b[1].r || b[1].s - a[1].s), i = l.findIndex(e => e[0] === pid), bits = []; if (l[i - 1]) bits.push(`↑ ${l[i - 1][1].n} ${l[i - 1][1].s}`); if (l[i + 1]) bits.push(`↓ ${l[i + 1][1].n} ${l[i + 1][1].s}`); $('meNear').textContent = bits.join('   ·   ') || 'Just you so far';
}

// ── views ───────────────────────────────────────────────────
function pad(cls, icon, text, msg) { const p = $('pad'); p.className = cls; $('hoof').textContent = icon; $('padText').textContent = text; $('raceMsg').textContent = msg; }
function render() {
  if (!joined) return; if (!state) { kicked(); return; } show('paused', !!state.paused);
  const ph = state.phase, racing = ph === 'ready' || ph === 'pick', place = state.done && state.done[pid]; show('race', racing); show('game', !racing); show('editBtn', ph === 'lobby');
  if (ph === 'ready') { running = false; runner = new Runner(); heat(); pad('wait', '🦌', 'GET SET', 'Thumbs ready…'); return; }
  if (ph === 'pick') {
    if (place) { if (running) navigator.vibrate?.([40, 60, 40]); running = false; pad('done', place === 1 ? '🏆' : '🏁', ord(place), place === 1 ? 'You won the race!' : 'You finished!'); }
    else if (runRace !== state.race || !running) { runRace = state.race; running = true; runner = new Runner(); sentAt = 0; sentV = -1; lastT = performance.now(); pad('', '🦌', 'TAP', 'Tap to run!'); navigator.vibrate?.(60); }
    return;
  }
  running = false; runRace = 0; const B = $('banner'), b = $('body'), s = scores[pid]; b.replaceChildren(); const say = (x, y) => { if (x) b.append(el('div', '', x)); if (y) b.append(el('div', 'sub', y)); };
  if (ph === 'lobby') { B.textContent = `You're in, ${me.name}!`; b.append(el('div', 'huge', '🦌')); say('Your reindeer is on the big screen.', 'The host starts when everyone has joined.'); }
  else if (ph === 'intro') { B.textContent = 'How to race'; b.append(el('div', 'huge', '👇')); say('Tap to gallop. Use two thumbs!', 'Too wild and the heat bar fills. Hit the top and you stumble.'); }
  else if (ph === 'announce') { B.textContent = state.final ? 'Midnight Final' : `Race ${state.race}`; b.append(el('div', 'huge', state.final ? '🕛' : '🦌')); say(state.final ? 'Every place is worth double!' : 'Get to the starting line.', 'Hold your phone with both hands.'); }
  else if (ph === 'finish') { B.textContent = s && s.p ? `You came ${ord(s.p)}` : 'Race over'; b.append(el('div', 'pts', `+${s ? s.l : 0}`)); say(!s || !s.l ? 'Tap next time to get moving!' : s.p === 1 ? 'Champion gallop!' : s.p <= 3 ? 'On the podium!' : 'Good run!'); }
  else if (ph === 'standings') { B.textContent = 'Standings'; b.append(el('div', 'huge', s && s.r === 1 ? '👑' : '🎇')); say(s ? `You're #${s.r} with ${s.s} points` : '', state.race === state.total - 1 ? 'The Midnight Final is next: double points.' : 'Next race coming up.'); }
  else if (ph === 'final') { B.textContent = 'Happy New Year!'; b.append(el('div', 'huge', s && s.r === 1 ? '🏆' : '🎆')); say(s ? `You finished #${s.r} with ${s.s} points` : '', s && s.r === 1 ? 'Reindeer Races champion!' : 'Thanks for racing!'); }
}
function heat() { $('heatIn').style.width = (100 - runner.heat * 100) + '%'; }

// ── tapping ─────────────────────────────────────────────────
let hitT = null;
$('race').addEventListener('pointerdown', e => { e.preventDefault(); if (!running || state?.paused) return; if (runner.tap()) { const p = $('pad'); p.classList.add('hit'); clearTimeout(hitT); hitT = setTimeout(() => p.classList.remove('hit'), 55); } });
for (const ev of ['touchstart', 'touchmove', 'contextmenu', 'dblclick', 'gesturestart']) $('race').addEventListener(ev, e => e.preventDefault(), { passive: false });
function loop(now) {
  requestAnimationFrame(loop); if (!running) return; let dt = Math.min(0.25, (now - lastT) / 1000); lastT = now; if (state?.paused) return;
  let v = 0; while (dt > 0) { const h = Math.min(dt, 1 / 60); v = runner.step(h); dt -= h; } heat();
  const st = runner.stumble > 0; if (st !== wasStumble) { wasStumble = st; if (st) { pad('stumble', '💫', 'WHOA!', 'You stumbled! Slow down a little'); navigator.vibrate?.(200); } else pad('', '🦌', 'TAP', 'Tap to run!'); }
  const due = now - sentAt; if (due > 180 && (Math.abs(v - sentV) > 0.03 || due > 450)) { if (v === 0 && sentV === 0 && due < 900) return; sentAt = now; sentV = v; net.set(`rooms/${room}/picks/${state.race}/${pid}`, pack(v, st, ++seq)).catch(() => {}); }
}
requestAnimationFrame(loop);

// ── boot ────────────────────────────────────────────────────
(async () => {
  const s = loadMe(), ur = (qs.get('room') || '').toUpperCase().slice(0, 4); $('room').value = ur || (s ? s.room : ''); if (s) { $('name').value = me.name = s.name || ''; if (s.theme) me.theme = s.theme; } themes(); paint(); $('joinBtn').onclick = join;
  $('editBtn').onclick = () => { joined = false; unsub.forEach(u => u()); unsub = []; show('game', false); show('me', false); show('workshop'); $('joinBtn').textContent = 'Save & rejoin'; };
  try { net = await initNet(firebaseConfig, { local: qs.has('local') }); } catch (e) { console.error(e); }
  if (!net) { $('joinErr').textContent = isConfigured(firebaseConfig) ? 'Could not reach the game server. Check your signal and refresh.' : 'The host has not finished setup.'; return; }
  if (s && s.room && (!ur || ur === s.room)) try { const d = await net.get(`rooms/${s.room}/players/${net.uid}`); if (d && d.name) { room = s.room; pid = net.uid; me = { name: d.name, theme: d.theme || me.theme, photo: d.photo || null }; if (me.photo) { img = new Image(); img.onload = paint; img.src = me.photo; } enter(); } } catch {}
})();
