// All sound is synthesized in the browser (no audio files needed).
// Voices use the browser's built-in speech engine. Custom clips from config.js win when present.
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const BELLS = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];

const FEMALE = /female|aria|jenny|ava|emma|michelle|ana\b|sonia|libby|maisie|zira|hazel|susan|samantha|karen|moira|tessa|serena|kate|victoria|allison|google us english/i;

export class AudioKit {
  constructor(custom = {}) { this.custom = custom; this.ctx = null; this.muted = false; this.clips = new Set(); this.voiceClip = null; this.turn = 0; this.lastPeg = 0; this.voices = [];
    if ('speechSynthesis' in window) { const load = () => { this.voices = speechSynthesis.getVoices(); }; load(); speechSynthesis.addEventListener?.('voiceschanged', load); } }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; this.master.connect(this.ctx.destination);
      const n = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b; this.wind();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; for (const a of this.clips) a.muted = m; if (m && 'speechSynthesis' in window) speechSynthesis.cancel(); }
  setPaused(p) { for (const a of this.clips) { if (p) { a.dataset.held = '1'; a.pause(); } else { delete a.dataset.held; a.play().catch(() => {}); } } if (!this.ctx) return; if (p) this.ctx.suspend(); else this.ctx.resume(); if ('speechSynthesis' in window) { p ? speechSynthesis.pause() : speechSynthesis.resume(); } }

  tone(freq, { at = 0, dur = 0.3, type = 'sine', gain = 0.2, to = null } = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  bell(freq, gain = 0.15, at = 0) { this.tone(freq, { at, dur: 0.9, gain }); this.tone(freq * 2.76, { at, dur: 0.35, gain: gain * 0.35 }); this.tone(freq * 5.4, { at, dur: 0.15, gain: gain * 0.15 }); }
  pegHit(strength = 3) { if (!this.ctx) return; const now = this.ctx.currentTime; if (now - this.lastPeg < 0.045) return; this.lastPeg = now;
    this.bell(BELLS[Math.floor(Math.random() * BELLS.length)], Math.min(0.16, 0.03 + strength * 0.012)); }
  thud() { this.tone(140, { dur: 0.18, type: 'triangle', gain: 0.3, to: 50 }); }
  land() { this.thud(); [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, 0.14, 0.05 + i * 0.09)); }
  tick(last) { this.tone(last ? 1320 : 880, { dur: 0.08, type: 'square', gain: 0.06 }); }
  pop() { this.tone(500, { dur: 0.12, gain: 0.12, to: 1200 }); }
  release() { this.tone(900, { dur: 0.25, gain: 0.12, to: 220 }); }

  burst(dur, { freq = 6000, q = 0.8, gain = 0.2, at = 0, type = 'bandpass' } = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  sleigh(shakes = 6) { for (let i = 0; i < shakes; i++) { const at = i * 0.16; this.burst(0.11, { freq: 7500, q: 3, gain: 0.16, at }); this.tone(2637, { at, dur: 0.1, gain: 0.04 }); this.tone(3520, { at, dur: 0.08, gain: 0.03 }); } }
  fanfare() { [[523.25, 0], [659.25, 0.13], [783.99, 0.26], [1046.5, 0.39], [783.99, 0.6], [1046.5, 0.73]].forEach(([f, at], i) => { this.tone(f, { at, dur: i === 5 ? 0.9 : 0.16, type: 'sawtooth', gain: 0.09 }); this.tone(f * 2, { at, dur: i === 5 ? 0.9 : 0.16, type: 'square', gain: 0.03 }); }); }
  wind() { const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.7; g.gain.value = 0.035;
    l.frequency.value = 0.09; lg.gain.value = 220; l.connect(lg); lg.connect(f.frequency);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); l.start(); }

  // ── audience ─────────────────────────────────────────────
  applauseBuffer(seed, people, dur) {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * dur), buf = c.createBuffer(2, n, sr), Lc = buf.getChannelData(0), Rc = buf.getChannelData(1), r = rng(seed * 7919 + 13);
    for (let p = 0; p < people; p++) {
      const pan = r(), rate = 2.6 + r() * 2.8, decay = (0.003 + r() * 0.009) * sr, amp = 0.35 + r() * 0.65, len = Math.floor(decay * 5), stop = dur - r() * 1.6;
      let t = r() * 0.7;
      while (t < stop) { const i0 = Math.floor(t * sr);
        for (let i = 0; i < len && i0 + i < n; i++) { const s = (Math.random() * 2 - 1) * Math.exp(-i / decay) * amp; Lc[i0 + i] += s * (1 - pan); Rc[i0 + i] += s * pan; }
        t += (1 / rate) * (0.8 + r() * 0.4); }
    }
    const norm = 1.6 / Math.sqrt(people), fin = sr * 0.2, fout = sr * 1.8;
    for (let i = 0; i < n; i++) { const e = Math.min(1, i / fin, (n - i) / fout) * norm; Lc[i] *= e; Rc[i] *= e; }
    return buf;
  }
  cheer(at, r) { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), base = 280 + r() * 260, d = 0.5 + r() * 0.5;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 1.9, t + d * 0.35); o.frequency.linearRampToValueAtTime(base * 1.3, t + d);
    f.type = 'bandpass'; f.frequency.value = 1100 + r() * 500; f.Q.value = 2.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + 0.05); }
  whistle(at, r) { const f0 = 1700 + r() * 500; this.tone(f0, { at, dur: 0.22, gain: 0.035, to: f0 * 1.5 }); this.tone(f0 * 1.5, { at: at + 0.22, dur: 0.3, gain: 0.03, to: f0 * 1.1 }); }
  gasp() { const c = this.ctx; for (let i = 0; i < 7; i++) { const t = c.currentTime + i * 0.02, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), b = 150 + i * 28;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(b, t); o.frequency.linearRampToValueAtTime(b * 1.45, t + 1.1);
      f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(900, t + 1.1);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
      o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1.6); } }

  // A different crowd every round: size, pace, tone, cheers and whistles all change with the seed.
  async applause(round = 1, { amazed = false } = {}) {
    if (this.muted) return;
    if (amazed && this.custom.amazed && await this.playFile(this.custom.amazed)) return;
    const list = this.custom.applause || [];
    if (!amazed && list.length && await this.playFile(list[(round - 1) % list.length])) return;
    if (!this.ctx) return;
    const c = this.ctx, r = rng(round * 101 + (amazed ? 999 : 0));
    const people = amazed ? 170 : Math.round(22 + round * 7 + r() * 14), dur = amazed ? 9.5 : 4.2 + r() * 2.2 + round * 0.08, delay = amazed ? 1.2 : 0;
    if (amazed) this.gasp();
    const s = c.createBufferSource(), f = c.createBiquadFilter(), hs = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.applauseBuffer(round + (amazed ? 500 : 0), people, dur);
    f.type = 'bandpass'; f.frequency.value = 1300 + r() * 1500; f.Q.value = 0.45 + r() * 0.3;
    hs.type = 'highshelf'; hs.frequency.value = 5000; hs.gain.value = -4 + r() * 8; g.gain.value = amazed ? 0.95 : 0.55 + Math.min(0.3, round * 0.02);
    s.connect(f); f.connect(hs); hs.connect(g); g.connect(this.master); s.start(c.currentTime + delay);
    const cheers = amazed ? 9 : Math.floor(r() * 3 + round / 5), whistles = amazed ? 5 : Math.floor(r() * 2.4);
    for (let i = 0; i < cheers; i++) this.cheer(delay + 0.2 + r() * (dur - 2), r);
    for (let i = 0; i < whistles; i++) this.whistle(delay + 0.4 + r() * (dur - 2.5), r);
  }

  // ── voices ───────────────────────────────────────────────
  // Plays a clip from /audio. Resolves false when the file is missing, so callers fall back to the built-in sound.
  playFile(url, voice = false) {
    return new Promise(res => {
      if (!url || this.muted) return res(false);
      const a = new Audio(url); let started = false, done = false;
      const fin = v => { if (done) return; done = true; this.clips.delete(a); if (this.voiceClip?.a === a) this.voiceClip = null; res(v); };
      a.addEventListener('playing', () => { started = true; }); a.addEventListener('ended', () => fin(true)); a.addEventListener('error', () => fin(started));
      this.clips.add(a); if (voice) { this.voiceClip?.stop(); this.voiceClip = { a, stop: () => { a.pause(); fin(true); } }; }
      a.play().catch(() => { if (!a.dataset.held) fin(false); });
    });
  }
  // Best voice on this device: natural/neural voices first, then the role's preferred names.
  pickVoice(prefer, avoid) {
    const score = v => (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 10 : 0) + (prefer.test(v.name) ? 6 : 0) - (avoid && avoid.test(v.name) ? 12 : 0) + (/^en[-_]?(us|gb)?$/i.test(v.lang) ? 1 : 0) - (/espeak|compact/i.test(v.name + v.voiceURI) ? 5 : 0);
    return this.voices.filter(v => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] || null;
  }
  speak(text, { pitch = 1, rate = 1, prefer = /./, avoid = null } = {}) {
    return new Promise(res => {
      if (this.muted || !('speechSynthesis' in window)) return res();
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      try { const u = new SpeechSynthesisUtterance(text), v = this.pickVoice(prefer, avoid); if (v) u.voice = v; u.lang = v ? v.lang : 'en-US';
        u.pitch = pitch; u.rate = rate; u.volume = 1; u.onend = fin; u.onerror = fin;
        speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { fin(); }
      setTimeout(fin, 2500 + text.length * 120);
    });
  }
  hush() { this.turn++; this.voiceClip?.stop(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
  // Clip first, spoken line second. "turn" stops a late fallback from talking over the next screen.
  async say(clip, fallback) { const t = ++this.turn; if (clip && await this.playFile(clip, true)) return; if (t === this.turn) await fallback(); }
  santa(text) { return this.speak(text, { pitch: 0.75, rate: 0.9, prefer: /christopher|ryan|guy|roger|eric|steffan|davis|daniel|arthur|george|google uk english male|\bmale\b|david|alex/i, avoid: FEMALE }); }
  hype(text) { return this.speak(text, { pitch: 1.2, rate: 1.08, prefer: /aria|jenny|ava|samantha|google us english|zira|karen/i }); }
  storyVoice(text) { return this.speak(text, { pitch: 1, rate: 0.95, prefer: /sonia|libby|ava|serena|kate|google uk english female|moira|hazel|samantha/i }); }
  story(text, page) { return this.say((this.custom.story || [])[page], () => this.storyVoice(text)); }
  twist(text) { return this.say(this.custom.twist, () => this.santa(text)); }

  async announceRound(n, total) {
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
    if (n === total) return this.say(this.custom.finalRound, () => { this.fanfare(); return this.hype('Final round!'); });
    return this.say((this.custom.rounds || {})[n], () => { this.sleigh(); return this.santa(`Ho, ho, ho! Round ${words[n] || n}!`); });
  }
}
