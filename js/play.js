// THE DROP · phone controller ("The Workshop")
import { initNet, isConfigured } from './net.js';
import { THEMES, themeById, drawAvatar } from './themes.js';
import { firebaseConfig } from '../config.js';

const $ = id => document.getElementById(id), qs = new URLSearchParams(location.search);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const ME_KEY = 'the-drop-me';

let net = null, room = '', pid = '', joined = false, state = null, scores = {}, unsub = [];
let me = { name: '', theme: THEMES[Math.floor(Math.random() * THEMES.length)].id, photo: null }, photoImg = null;
let myPick = { round: 0, slot: -1 }, lastKey = '', tLeft = 0, tInt = null, lastAim = 0, aimTimer = null;

// ── Workshop (profile) ──────────────────────────────────────
function paintPreview() {
  const th = themeById(me.theme);
  drawAvatar($('preview'), { name: $('name').value || me.name || '?', theme: th, img: photoImg });
  drawAvatar($('meAv'), { name: me.name || '?', theme: th, img: photoImg });
  document.documentElement.style.setProperty('--accent', th.c1 === '#ffffff' ? th.c2 : th.c1);
}
function buildThemes() {
  const box = $('themes'); box.replaceChildren();
  for (const t of THEMES) { const b = el('button', 'th' + (t.id === me.theme ? ' on' : '')); b.type = 'button'; b.append(el('b', '', t.emoji), document.createTextNode(t.name));
    b.onclick = () => { me.theme = t.id; buildThemes(); paintPreview(); }; box.append(b); }
}
$('photo').onchange = e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 160; const g = c.getContext('2d'), m = Math.min(im.width, im.height);
    g.drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, 160, 160); me.photo = c.toDataURL('image/jpeg', 0.72); URL.revokeObjectURL(url);
    photoImg = new Image(); photoImg.onload = paintPreview; photoImg.src = me.photo; };
  im.onerror = () => { $('joinErr').textContent = 'That photo could not be read. Try again.'; };
  im.src = url;
};
$('name').oninput = paintPreview;

async function join() {
  const err = $('joinErr'); err.textContent = '';
  const name = $('name').value.trim().slice(0, 14), r = $('room').value.trim().toUpperCase();
  if (!net) { err.textContent = 'The game is not connected yet. Ask the host to finish setup.'; return; }
  if (r.length !== 4) { err.textContent = 'Enter the 4-letter room code from the big screen.'; return; }
  if (!name) { err.textContent = 'Type your name first.'; return; }
  $('joinBtn').disabled = true;
  try {
    const st = await net.get(`rooms/${r}/state`);
    if (!st) { err.textContent = 'No game found with that code.'; return; }
    if (st.game === 'reindeer') { err.textContent = 'That code is for Reindeer Races. Scan the QR code on that screen.'; return; }
    const exists = await net.get(`rooms/${r}/players/${net.uid}/name`);
    if (!exists && !st.joinOpen) { err.textContent = 'This game already started. Ask the host to open joining from the menu (Esc).'; return; }
    room = r; pid = net.uid; me.name = name;
    await net.set(`rooms/${room}/players/${pid}`, { name, theme: me.theme, photo: me.photo, at: Date.now() });
    localStorage.setItem(ME_KEY, JSON.stringify({ room, name, theme: me.theme }));
    enter();
  } catch (e) { console.error(e); err.textContent = 'Could not connect. Check your signal and try again.'; }
  finally { $('joinBtn').disabled = false; }
}
function loadMe() { try { return JSON.parse(localStorage.getItem(ME_KEY)); } catch { return null; } }

function enter() {
  joined = true; unsub.forEach(u => u()); unsub = [];
  show('workshop', false); show('game'); show('me'); $('roomTag').textContent = room; paintPreview();
  unsub.push(net.on(`rooms/${room}/state`, s => { state = s; render(); }));
  unsub.push(net.on(`rooms/${room}/scores`, s => { scores = s || {}; renderMe(); render(true); }));
  unsub.push(net.on(`rooms/${room}/players/${pid}/name`, n => { if (joined && n == null && state) kicked(); }));
  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {}
}
function kicked() {
  joined = false; unsub.forEach(u => u()); unsub = []; localStorage.removeItem(ME_KEY);
  show('me', false); show('paused', false); setTimer(0); $('banner').textContent = 'You left the game'; $('body').replaceChildren(el('div', 'sub', 'The host removed you or ended the game. Thanks for playing!'));
}

// ── game views ──────────────────────────────────────────────
function setTimer(sec) {
  clearInterval(tInt); tLeft = sec; const T = $('timer');
  const paint = () => { T.textContent = tLeft > 0 ? tLeft : ''; T.classList.toggle('urgent', tLeft <= 5); };
  paint(); if (sec > 0) tInt = setInterval(() => { if (state && state.paused) return; tLeft = Math.max(0, tLeft - 1); paint(); if (!tLeft) clearInterval(tInt); }, 1000);
}
function renderMe() {
  const s = scores[pid]; $('meScore').textContent = s ? s.s : 0;
  const R = $('meRank'); R.replaceChildren();
  if (!s || !s.r) { R.textContent = me.name; $('meNear').textContent = 'Rank shows after round 1'; return; }
  R.append(document.createTextNode(`#${s.r} `));
  if (s.d > 0) R.append(el('span', 'up', `▲ +${s.d}`)); else if (s.d < 0) R.append(el('span', 'down', `▼ ${s.d}`));
  // limited view: only the players right above and right below you
  const list = Object.entries(scores).sort((a, b) => a[1].r - b[1].r || b[1].s - a[1].s), i = list.findIndex(e => e[0] === pid), up = list[i - 1], dn = list[i + 1], bits = [];
  if (up) bits.push(`↑ ${up[1].n} ${up[1].s}`); if (dn) bits.push(`↓ ${dn[1].n} ${dn[1].s}`);
  $('meNear').textContent = bits.join('   ·   ') || 'Just you so far';
}

function render(scoresOnly = false) {
  if (!joined) return;
  if (!state) { kicked(); return; }
  show('paused', !!state.paused);
  const ph = state.phase, key = ph + ':' + state.round + ':' + state.stamp;
  if (scoresOnly && ph !== 'reveal' && ph !== 'checkin' && ph !== 'final') return;
  if (!scoresOnly && key === lastKey) return; lastKey = key;
  const B = $('banner'), body = $('body'), role = state.role, iAm = role && role.id === pid, aim = role && role.mode === 'aim', title = aim ? 'The House' : 'The Dropper';
  body.replaceChildren(); show('editBtn', ph === 'lobby');
  if (!scoresOnly) setTimer(ph === 'pick' || ph === 'stop' ? (state.timeLeft || 0) : 0);
  if (myPick.round !== state.round) myPick = { round: state.round, slot: -1 };
  const say = (big, sub) => { if (big) body.append(el('div', '', big)); if (sub) body.append(el('div', 'sub', sub)); };

  if (ph === 'lobby') { B.textContent = `You're in, ${me.name}!`; body.append(el('div', 'huge', themeById(me.theme).emoji)); say('Watch the big screen.', 'The host starts the game when everyone has joined.'); }
  else if (ph === 'book') { B.textContent = 'Story time'; body.append(el('div', 'huge', '📖')); say('Look at the big screen for the rules.'); }
  else if (ph === 'announce') { B.textContent = state.round === state.total ? 'Final round!' : `Round ${state.round}`; body.append(el('div', 'huge', iAm ? (aim ? '🏠' : '🎅') : '🎄')); say(iAm ? `You are ${title} this round!` : `${role ? role.name : 'Someone'} is ${title}.`, 'Get ready to pick your slot.'); }
  else if (ph === 'pick') {
    B.textContent = 'Where will it land?';
    const grid = el('div', 'slots');
    for (let i = 0; i < (state.slots || 7); i++) { const b = el('button', 'slot' + (myPick.slot === i ? ' on' : ''), i + 1); b.type = 'button';
      b.onclick = () => { if (!state || state.phase !== 'pick' || state.paused) return; myPick = { round: state.round, slot: i }; net.set(`rooms/${room}/picks/${state.round}/${pid}`, i).catch(console.warn);
        grid.querySelectorAll('.slot').forEach((x, k) => x.classList.toggle('on', k === i)); hint.textContent = `Slot ${i + 1} picked. Tap another to change.`; navigator.vibrate?.(15); };
      grid.append(b); }
    const hint = el('div', 'sub', myPick.slot >= 0 ? `Slot ${myPick.slot + 1} picked. Tap another to change.` : 'Tap a slot. You can change it until the timer ends.');
    body.append(grid, hint); if (iAm) body.append(el('div', 'sub', `You're ${title}: pick first, then you control Santa's arm.`));
  }
  else if (ph === 'stop') {
    const mine = myPick.slot >= 0 ? `Your pick: slot ${myPick.slot + 1}` : 'No pick this round (0 points)';
    if (iAm && !aim) { B.textContent = 'Stop Santa\'s arm!'; const d = el('button', 'dropBtn', 'DROP'); d.type = 'button';
      d.onclick = () => { if (state.paused) return; d.disabled = true; d.textContent = '🎁'; net.set(`rooms/${room}/stop/${state.round}`, { pid, t: Date.now() }).catch(console.warn); navigator.vibrate?.(40); };
      body.append(d, el('div', 'sub', mine)); }
    else if (iAm && aim) { B.textContent = 'You are The House'; const s = el('input'); s.type = 'range'; s.min = 0; s.max = 1000; s.value = 500;
      const send = () => { lastAim = Date.now(); net.set(`rooms/${room}/aim/${state.round}`, { pid, x: s.value / 1000 }).catch(console.warn); };
      s.oninput = () => { if (state.paused) return; clearTimeout(aimTimer); if (Date.now() - lastAim > 90) send(); else aimTimer = setTimeout(send, 90); };
      body.append(el('div', '', 'Slide Santa\'s hand'), s, el('div', 'sub', 'He lets go on his own when the timer hits 0.'), el('div', 'sub', mine)); }
    else { B.textContent = aim ? 'The House is aiming…' : 'Hold your breath…'; body.append(el('div', 'huge', aim ? '🏠' : '🎅')); say(`${role ? role.name : 'Someone'} is ${title}.`, mine); }
  }
  else if (ph === 'drop') { B.textContent = 'It\'s dropping!'; body.append(el('div', 'huge', '🔴')); say('Eyes on the big screen.', myPick.slot >= 0 ? `Your pick: slot ${myPick.slot + 1}` : 'No pick this round'); }
  else if (ph === 'reveal') { const s = scores[pid], slot = state.result ? state.result.slot + 1 : '?'; B.textContent = `It landed in slot ${slot}`;
    const pts = s ? s.l : 0; body.append(el('div', 'pts', `+${pts}`)); say(pts === 5 ? 'Direct hit!' : pts === 4 ? 'So close!' : pts > 1 ? 'Not bad!' : pts === 1 ? 'Just squeaked in!' : (s && s.p >= 0 ? 'Not this time.' : 'No pick, no points.'), s && s.p >= 0 ? `You picked slot ${s.p + 1}` : ''); }
  else if (ph === 'checkin' || ph === 'final') { const s = scores[pid]; B.textContent = ph === 'final' ? 'Final standings' : 'Halfway check-in'; body.append(el('div', 'huge', s && s.r === 1 ? '👑' : '🏠')); say(s ? `You're #${s.r} with ${s.s} points` : '', ph === 'final' ? (s && s.r === 1 ? 'You won The Drop!' : 'Thanks for playing!') : 'Full standings are on the big screen.'); }
  else if (ph === 'twist') { B.textContent = 'Plot twist!'; body.append(el('div', 'huge', '🏠')); say('The House takes over.', 'From now on, one player steers Santa\'s hand each round.'); }
}

// ── boot ────────────────────────────────────────────────────
(async function boot() {
  const saved = loadMe(), urlRoom = (qs.get('room') || '').toUpperCase().slice(0, 4);
  $('room').value = urlRoom || (saved ? saved.room : '');
  if (saved) { $('name').value = saved.name || ''; if (saved.theme) me.theme = saved.theme; me.name = saved.name || ''; }
  buildThemes(); paintPreview();
  $('joinBtn').onclick = join;
  $('editBtn').onclick = () => { joined = false; unsub.forEach(u => u()); unsub = []; lastKey = ''; show('game', false); show('me', false); show('workshop'); $('joinBtn').textContent = 'Save & rejoin'; };
  try { net = await initNet(firebaseConfig, { local: qs.has('local') }); } catch (e) { console.error(e); }
  if (!net) { $('joinErr').textContent = isConfigured(firebaseConfig) ? 'Could not reach the game server.' : 'The host has not finished setup (Firebase config is missing).'; return; }
  // seamless rejoin after a refresh or a locked phone
  if (saved && saved.room && (!urlRoom || urlRoom === saved.room)) {
    try { const d = await net.get(`rooms/${saved.room}/players/${net.uid}`); if (d && d.name) { room = saved.room; pid = net.uid; me = { name: d.name, theme: d.theme || me.theme, photo: d.photo || null };
        if (me.photo) { photoImg = new Image(); photoImg.onload = paintPreview; photoImg.src = me.photo; } enter(); } } catch {}
  }
})();
