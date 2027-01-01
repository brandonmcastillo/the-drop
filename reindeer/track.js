// 3D stage for Reindeer Races: a snowy track outside the city on New Year's Eve.
import * as THREE from 'three';

const HATS = [0xffc94d, 0xff4d8d, 0x4cc9f0, 0x9d4edd, 0x2dd47a, 0xff8c42];
const FW = ['#ffd166', '#ff4d8d', '#4cc9f0', '#b388ff', '#7dffb0', '#ffffff'];
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const std = o => new THREE.MeshStandardMaterial(o);
const rnd = (a, b) => a + Math.random() * (b - a);

export class Track {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
    const s = this.scene = new THREE.Scene();
    s.background = canvasTex(16, 512, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#050515'); q.addColorStop(0.5, '#151340'); q.addColorStop(0.8, '#3b2260'); q.addColorStop(1, '#6b3a6e'); g.fillStyle = q; g.fillRect(0, 0, w, h); });
    s.fog = new THREE.Fog(0x2a1d4d, 60, 190);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 600);
    s.add(new THREE.HemisphereLight(0xb9c4ff, 0x3a2f5e, 1.15));
    const key = new THREE.DirectionalLight(0xffe8c4, 2.2); key.position.set(-6, 18, 14); s.add(key);
    this.flash = new THREE.PointLight(0xffffff, 0, 160, 1); this.flash.position.set(0, 30, -30); s.add(this.flash);
    this.time = 0; this.mode = 'lobby'; this.deer = new Map(); this.len = 100; this.cx = 0; this.camPos = new THREE.Vector3(0, 9, 30); this.look = new THREE.Vector3(0, 2, 0); this.fireRate = 0.5; this.lanesW = 10;
    this.buildWorld(); this.buildSnow(); this.buildFireworks();
    this.track = new THREE.Group(); s.add(this.track); this.herd = new THREE.Group(); s.add(this.herd);
    this.resize(); window.addEventListener('resize', () => this.resize());
  }

  buildWorld() {
    const snow = std({ color: 0x7c86bd, roughness: 1 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 260), snow); this.ground.rotation.x = -Math.PI / 2; this.ground.position.set(0, -0.06, -50); this.scene.add(this.ground);
    // far backdrop moves with the camera (parallax)
    const far = this.far = new THREE.Group(); this.scene.add(far);
    const win = () => canvasTex(64, 128, (g) => { g.fillStyle = '#0e0c26'; g.fillRect(0, 0, 64, 128); for (let y = 6; y < 124; y += 10) for (let x = 5; x < 60; x += 10) { if (Math.random() < 0.48) { g.fillStyle = Math.random() < 0.8 ? '#ffd98a' : '#9fd8ff'; g.fillRect(x, y, 5, 6); } } });
    const mats = [0, 1, 2, 3].map(() => new THREE.MeshBasicMaterial({ map: win(), fog: false }));
    for (let i = 0; i < 46; i++) { const w = rnd(5, 11), h = rnd(10, 34) * (i % 7 === 0 ? 1.35 : 1), b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 5), mats[i % 4]); b.position.set(-150 + i * 6.7 + rnd(-2, 2), h / 2 - 2, -82 - rnd(0, 14)); far.add(b); }
    // clock tower
    const tower = new THREE.Group(); tower.position.set(0, 0, -70); far.add(tower);
    const stone = new THREE.MeshBasicMaterial({ color: 0x2a2450, fog: false }), gold = new THREE.MeshBasicMaterial({ color: 0xffc94d, fog: false });
    const body = new THREE.Mesh(new THREE.BoxGeometry(9, 30, 7), stone); body.position.y = 14; tower.add(body);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.8, 8), gold); trim.position.y = 29.2; tower.add(trim);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7, 9, 4), stone); roof.rotation.y = Math.PI / 4; roof.position.y = 34; tower.add(roof);
    this.clockCanvas = document.createElement('canvas'); this.clockCanvas.width = this.clockCanvas.height = 256; this.clockTex = new THREE.CanvasTexture(this.clockCanvas); this.clockTex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(4, 40), new THREE.MeshBasicMaterial({ map: this.clockTex, fog: false })); face.position.set(0, 24, 3.6); tower.add(face);
    this.setClock(54);
    // pines along the back fence, recycled around the camera
    const pine = std({ color: 0x1c5a46, roughness: 1 }), tip = std({ color: 0xf3f6ff, roughness: 1 }); this.pines = [];
    for (let i = 0; i < 34; i++) { const t = new THREE.Group(); [[1.3, 2, 0.9], [1, 1.7, 2], [0.65, 1.4, 3]].forEach(([a, h, y]) => { const c = new THREE.Mesh(new THREE.ConeGeometry(a, h, 8), pine); c.position.y = y; t.add(c); }); const c = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 8), tip); c.position.y = 3.5; t.add(c); t.scale.setScalar(rnd(1, 2.1)); t.position.set(-90 + i * 5.4, 0, -rnd(7, 26)); this.pines.push(t); this.scene.add(t); }
  }
  setClock(min) {   // minutes past 11 pm; 60 = midnight
    const g = this.clockCanvas.getContext('2d'), hand = (a, l, w) => { g.save(); g.translate(128, 128); g.rotate(a); g.fillStyle = '#1b1440'; g.fillRect(-w / 2, -l, w, l + 10); g.restore(); };
    g.fillStyle = '#fff3cf'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#d49a1c'; g.lineWidth = 16; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.stroke();
    for (let i = 0; i < 12; i++) { g.save(); g.translate(128, 128); g.rotate(i * Math.PI / 6); g.fillStyle = '#1b1440'; g.fillRect(-4, -104, 8, i % 3 ? 12 : 24); g.restore(); }
    hand((11 + min / 60) * Math.PI / 6, 58, 13); hand(min * Math.PI / 30, 90, 8); this.clockTex.needsUpdate = true;
  }
  buildSnow() {
    const N = 1800, p = this.snowPos = new Float32Array(N * 3); this.snowV = new Float32Array(N);
    for (let i = 0; i < N; i++) { p[i * 3] = rnd(-50, 50); p[i * 3 + 1] = rnd(0, 34); p[i * 3 + 2] = rnd(-40, 24); this.snowV[i] = rnd(1, 2.8); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.dot = canvasTex(32, 32, g => { const q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.4, 'rgba(255,255,255,.6)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); });
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({ map: this.dot, size: 0.24, transparent: true, opacity: 0.85, depthWrite: false, fog: false })); this.snow.frustumCulled = false; this.scene.add(this.snow);
  }
  buildFireworks() {
    this.bursts = []; const N = 90;
    for (let b = 0; b < 12; b++) { const geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.Points(geo, new THREE.PointsMaterial({ map: this.dot, size: 1.5, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.frustumCulled = false; this.scene.add(m);
      this.bursts.push({ m, pos, vel: new Float32Array(N * 3), t: 9, N }); }
  }
  firework() {
    const b = this.bursts.find(x => x.t > 2.2); if (!b) return false;
    const x = this.cx + rnd(-30, 30), y = this.mode === 'race' ? rnd(7, 15) : rnd(12, 25), z = rnd(-62, -48), sp = rnd(8, 13), col = FW[Math.floor(Math.random() * FW.length)];
    for (let i = 0; i < b.N; i++) { const a = Math.random() * 6.283, u = rnd(-1, 1), q = Math.sqrt(1 - u * u), k = sp * rnd(0.75, 1); b.pos.set([x, y, z], i * 3); b.vel.set([Math.cos(a) * q * k, u * k, Math.sin(a) * q * k], i * 3); }
    b.t = 0; b.m.material.color.set(col); this.flash.color.set(col); this.flash.intensity = 260; this.flash.position.set(x, y, z + 20); this.onBoom && this.onBoom(); return true;
  }

  // ── reindeer ─────────────────────────────────────────────
  makeDeer(p, i) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const fur = std({ color: [0x9a6236, 0x85522c, 0xa8733f, 0x74482a][i % 4], roughness: 0.9 }), light = std({ color: 0xe9d3b0, roughness: 1 }), dark = std({ color: 0x3a2417, roughness: 0.8 }), horn = std({ color: 0xd9b98a, roughness: 0.7 });
    const add = (geo, mat, x, y, z, par = inner) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); par.add(m); return m; };
    const body = add(new THREE.CapsuleGeometry(0.36, 0.85, 4, 12), fur, 0, 1.15, 0); body.rotation.z = Math.PI / 2;
    add(new THREE.SphereGeometry(0.15, 10, 8), light, -0.82, 1.32, 0);
    const blanket = add(new THREE.CylinderGeometry(0.4, 0.4, 0.52, 16, 1, true), std({ color: new THREE.Color(p.color), roughness: 0.6, side: THREE.DoubleSide, emissive: new THREE.Color(p.color), emissiveIntensity: 0.25 }), -0.05, 1.15, 0); blanket.rotation.z = Math.PI / 2;
    for (const x of [-0.31, 0.21]) { const t = add(new THREE.TorusGeometry(0.4, 0.035, 6, 20), std({ color: 0xffc94d, metalness: 0.7, roughness: 0.3, emissive: 0x6a4600 }), x, 1.15, 0); t.rotation.y = Math.PI / 2; }
    const neck = new THREE.Group(); neck.position.set(0.58, 1.3, 0); inner.add(neck);
    const nk = add(new THREE.CylinderGeometry(0.17, 0.25, 0.75, 10), fur, 0.16, 0.25, 0, neck); nk.rotation.z = -0.55; add(new THREE.SphereGeometry(0.2, 10, 8), light, 0.1, 0.02, 0, neck);
    const head = new THREE.Group(); head.position.set(0.42, 0.62, 0); neck.add(head);
    const sk = add(new THREE.SphereGeometry(0.25, 14, 10), fur, 0, 0, 0, head); sk.scale.set(1.15, 1, 0.9);
    const mz = add(new THREE.SphereGeometry(0.16, 12, 8), light, 0.27, -0.07, 0, head); mz.scale.set(1.3, 0.85, 0.9); add(new THREE.SphereGeometry(0.07, 8, 6), dark, 0.46, -0.03, 0, head);
    for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.045, 8, 6), dark, 0.16, 0.08, 0.19 * s, head); const ear = add(new THREE.SphereGeometry(0.1, 8, 6), fur, -0.1, 0.13, 0.28 * s, head); ear.scale.set(0.6, 0.6, 1.5);
      const a = new THREE.Group(); a.position.set(-0.08, 0.2, 0.12 * s); a.rotation.x = 0.45 * s; head.add(a);
      add(new THREE.CylinderGeometry(0.025, 0.04, 0.7, 6), horn, 0, 0.33, 0, a); const b1 = add(new THREE.CylinderGeometry(0.02, 0.028, 0.34, 6), horn, 0.12, 0.38, 0, a); b1.rotation.z = -0.9; const b2 = add(new THREE.CylinderGeometry(0.02, 0.028, 0.3, 6), horn, -0.1, 0.55, 0, a); b2.rotation.z = 0.8; }
    const hc = HATS[i % HATS.length], hat = add(new THREE.ConeGeometry(0.17, 0.48, 14), std({ color: hc, emissive: hc, emissiveIntensity: 0.35, roughness: 0.4 }), 0, 0.45, 0, head); hat.rotation.z = 0.08; add(new THREE.SphereGeometry(0.07, 8, 6), std({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.4 }), -0.02, 0.7, 0, head);
    const legs = []; for (const [x, z] of [[0.42, 0.18], [0.42, -0.18], [-0.45, 0.18], [-0.45, -0.18]]) { const l = new THREE.Group(); l.position.set(x, 0.98, z); inner.add(l); add(new THREE.CylinderGeometry(0.085, 0.055, 0.85, 8), fur, 0, -0.42, 0, l); add(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 8), dark, 0, -0.88, 0, l); legs.push(l); }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 36), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false })); tag.position.set(0.1, 3.45, 0); tag.renderOrder = 10; g.add(tag);
    return { g, inner, neck, legs, ring, tag, phase: Math.random() * 6, x: 0, v: 0, tilt: 0, lean: 0, name: '', canvas: null };
  }
  paintTag(d, p) {
    if (d.tag.material.map) d.tag.material.map.dispose();
    d.tag.material.map = canvasTex(256, 200, g => { g.drawImage(p.canvas, 60, 0, 136, 136); g.font = '800 38px system-ui,sans-serif'; const w = Math.min(244, g.measureText(p.name).width + 26); g.fillStyle = 'rgba(8,6,30,.82)'; g.beginPath(); g.roundRect(128 - w / 2, 142, w, 50, 25); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.name, 128, 168, 226); });
    d.tag.material.needsUpdate = true; d.name = p.name; d.canvas = p.url;
  }
  setHerd(players) {
    const ids = new Set(players.map(p => p.id));
    for (const [id, d] of [...this.deer]) if (!ids.has(id)) { this.herd.remove(d.g); d.g.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); this.deer.delete(id); }
    const n = Math.max(1, players.length), gap = this.gap = Math.max(1.35, Math.min(2.5, 17 / n)); this.lanesW = n * gap;
    players.forEach((p, i) => { let d = this.deer.get(p.id); if (!d) { d = this.makeDeer(p, i); this.herd.add(d.g); this.deer.set(p.id, d); } if (d.name !== p.name || d.canvas !== p.url) this.paintTag(d, p);
      d.lane = i; d.z = (i + 0.5) * gap - this.lanesW / 2; const s = n > 12 ? 1.5 : n > 7 ? 1.9 : 2.3; d.tag.scale.set(s * 1.28, s, 1); d.g.position.set(d.x, 0, d.z); });
    this.pines.forEach(t => { if (t.position.z > -this.lanesW / 2 - 4) t.position.z = -this.lanesW / 2 - rnd(4, 22); });
  }
  buildTrack(len) {
    this.len = len; const g = this.track; g.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); g.clear();
    const W = this.lanesW, total = len + 46, add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
    const ice = add(new THREE.PlaneGeometry(total, W), std({ color: 0x5a6cb4, roughness: 0.35, metalness: 0.1 }), len / 2 + 8, 0, 0); ice.rotation.x = -Math.PI / 2;
    const n = Math.round(W / this.gap), lineM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }), goldM = std({ color: 0xffc94d, emissive: 0x8a5a00, metalness: 0.6, roughness: 0.3 });
    for (let i = 1; i < n; i++) { const l = add(new THREE.PlaneGeometry(total, 0.06), lineM, len / 2 + 8, 0.015, i * this.gap - W / 2); l.rotation.x = -Math.PI / 2; }
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(total, 0.22, 0.22), goldM, len / 2 + 8, 0.1, s * (W / 2 + 0.15));
    const start = add(new THREE.PlaneGeometry(0.4, W), new THREE.MeshBasicMaterial({ color: 0xffffff }), 1.3, 0.02, 0); start.rotation.x = -Math.PI / 2;
    for (let f = 0.25; f < 1; f += 0.25) { const q = add(new THREE.PlaneGeometry(0.25, W), new THREE.MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.55 }), len * f, 0.02, 0); q.rotation.x = -Math.PI / 2; const s = add(new THREE.PlaneGeometry(4.6, 1.5), new THREE.MeshBasicMaterial({ map: canvasTex(368, 120, (c, w, h) => { c.fillStyle = '#1b1440'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffc94d'; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10); c.fillStyle = '#ffe6a6'; c.font = '800 62px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(f === 0.5 ? 'HALFWAY' : f === 0.25 ? '¼ DONE' : 'LAST ¼', w / 2, h / 2 + 4); }) }), len * f, 2.1, -W / 2 - 1.2); s.rotation.y = 0; }
    // fairy lights on posts along the back
    const bulb = new THREE.SphereGeometry(0.1, 8, 6), cols = [0xffd166, 0xff4d8d, 0x4cc9f0, 0xb388ff].map(c => new THREE.MeshBasicMaterial({ color: c })), N = Math.floor(total / 1.1), inst = cols.map(m => { const q = new THREE.InstancedMesh(bulb, m, Math.ceil(N / 4)); q.count = 0; q.frustumCulled = false; g.add(q); return q; }), M = new THREE.Matrix4();
    for (let i = 0; i < N; i++) { const q = inst[i % 4]; M.setPosition(-14 + i * 1.1, 3.2 - Math.abs(Math.sin(i * 1.1 / 9 * Math.PI)) * 0.8, -W / 2 - 1.5); q.setMatrixAt(q.count++, M); }
    for (let x = -14; x < len + 30; x += 9) add(new THREE.CylinderGeometry(0.06, 0.08, 3.3, 6), goldM, x, 1.6, -W / 2 - 1.5);
    // finish: checkered line and arch
    const chk = canvasTex(64, 512, (c) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 4; x++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fff'; c.fillRect(x * 16, y * 16, 16, 16); } });
    const fl = add(new THREE.PlaneGeometry(1.4, W), new THREE.MeshBasicMaterial({ map: chk }), len + 0.7, 0.025, 0); fl.rotation.x = -Math.PI / 2;
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.22, 0.26, 7.4, 12), goldM, len + 0.7, 3.7, s * (W / 2 + 0.6));
    const d = new Date(), yr = d.getMonth() > 5 ? d.getFullYear() + 1 : d.getFullYear();
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.6), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvasTex(1000, 260, (c, w, h) => { c.fillStyle = '#1b1440'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffc94d'; c.lineWidth = 16; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#ffe6a6'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 150px Limelight, Georgia, serif'; c.fillText('FINISH ' + yr, w / 2, h / 2 + 8, w - 60); }) })); ban.position.set(len + 0.7, 7.2, -W / 2 - 0.4); g.add(ban);
  }
  podium(ids) {
    const g = this.track; g.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); g.clear();
    const H = [2.6, 1.7, 1], X = [0, -3.4, 3.4]; for (const d of this.deer.values()) { d.g.visible = false; d.v = 0; d.x = 0; }
    ids.slice(0, 3).forEach((id, k) => { const col = [0xffc94d, 0xcfd8ea, 0xd08a4e][k], b = new THREE.Mesh(new THREE.BoxGeometry(3.1, H[k], 2.6), std({ color: col, metalness: 0.5, roughness: 0.35, emissive: col, emissiveIntensity: 0.18 })); b.position.set(X[k], H[k] / 2, 0); g.add(b);
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(128, 128, c => { c.fillStyle = '#1b1440'; c.font = '900 112px Limelight, Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k + 1, 64, 70); }) })); num.position.set(X[k], H[k] / 2, 1.32); g.add(num);
      const d = this.deer.get(id); if (d) { d.g.visible = true; d.g.position.set(X[k] - 0.1, H[k], 0); d.g.rotation.y = -0.5; d.tag.scale.set(2.9, 2.3, 1); d.podium = H[k]; } });
    this.mode = 'podium'; this.cx = 0;
  }
  resetHerd() { for (const d of this.deer.values()) { d.g.visible = true; d.g.rotation.y = 0; d.podium = null; d.x = 0; d.v = 0; d.tilt = 0; } }
  setDeer(id, x, v, stumble, lead) { const d = this.deer.get(id); if (!d) return; d.x = x; d.v = v; d.stumble = stumble; d.lead = lead; }
  setView(m) { this.mode = m; }
  resize() { const w = window.innerWidth, h = window.innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  update(dt) {
    const t = this.time += dt, k = 1 - Math.exp(-dt * 2.6);
    let lead = -1e9, tail = 1e9;
    for (const d of this.deer.values()) {
      if (d.podium == null) { d.g.position.set(d.x, 0, d.z); lead = Math.max(lead, d.x); tail = Math.min(tail, d.x); }
      d.phase += dt * (d.v > 0.05 ? 5 + d.v * 9 : 0); const run = Math.min(1, d.v * 1.4), s = Math.sin(d.phase);
      d.legs[0].rotation.z = s * 0.85 * run; d.legs[1].rotation.z = Math.sin(d.phase + 0.5) * 0.85 * run; d.legs[2].rotation.z = -Math.sin(d.phase + 0.3) * 0.85 * run; d.legs[3].rotation.z = -Math.sin(d.phase + 0.8) * 0.85 * run;
      const hop = d.podium != null ? Math.abs(Math.sin(t * 4 + d.lane)) * 0.3 : 0; d.inner.position.y = Math.abs(Math.sin(d.phase)) * 0.22 * run + hop;
      d.tilt += ((d.stumble ? -0.42 : Math.sin(d.phase) * 0.07 * run) - d.tilt) * Math.min(1, dt * 12); d.inner.rotation.z = d.tilt; d.inner.rotation.x = d.stumble ? Math.sin(t * 22) * 0.16 : 0;
      d.neck.rotation.z = Math.sin(d.phase + 1) * 0.1 * run + (d.v < 0.05 ? Math.sin(t * 1.5 + d.lane) * 0.05 : 0);
      d.ring.material.opacity += ((d.lead ? 0.65 + Math.sin(t * 8) * 0.25 : 0) - d.ring.material.opacity) * Math.min(1, dt * 8);
    }
    if (lead < -1e8) { lead = 0; tail = 0; }
    // camera
    const W = this.lanesW, asp = Math.max(1, this.camera.aspect), P = this.want || (this.want = new THREE.Vector3()), Q = this.wantL || (this.wantL = new THREE.Vector3());
    if (this.mode === 'race') { const spread = Math.min(26, lead - tail), fx = lead - spread * 0.42 + 1.5, D = Math.max(15 + W * 0.72, (spread + 13) / asp * 1.55); P.set(fx - 3, 3.6 + W * 0.3 + D * 0.06, D); Q.set(fx, 3.1, -W * 0.06); }
    else if (this.mode === 'grid') { P.set(13 + W * 0.25, 3.6 + W * 0.22, 11 + W * 0.62); Q.set(1.5, 2.8, 0); }
    else if (this.mode === 'finish') { P.set(this.len + 11, 4.5 + W * 0.26, 13 + W * 0.75); Q.set(this.len - 2, 3.4, 0); }
    else if (this.mode === 'podium') { P.set(Math.sin(t * 0.25) * 2.5, 5, 17 / Math.min(1.3, asp) * 1.15); Q.set(0, 4.3, 0); }
    else { P.set(2 + Math.sin(t * 0.12) * 3, 6 + W * 0.25, 20 + W * 0.5); Q.set(0, 5.5, 0); }
    this.camPos.lerp(P, k); this.look.lerp(Q, k); this.camera.position.copy(this.camPos); this.camera.lookAt(this.look); this.cx = this.look.x;
    this.far.position.x = this.cx * 0.93; this.ground.position.x = this.cx;
    for (const p of this.pines) { if (p.position.x < this.cx - 92) p.position.x += 183.6; else if (p.position.x > this.cx + 92) p.position.x -= 183.6; }
    // snow
    const a = this.snowPos; for (let i = 0, n = this.snowV.length; i < n; i++) { const j = i * 3; a[j + 1] -= this.snowV[i] * dt; a[j] += Math.sin(t + i) * 0.3 * dt; if (a[j + 1] < 0) a[j + 1] += 34; if (a[j] < this.cx - 50) a[j] += 100; else if (a[j] > this.cx + 50) a[j] -= 100; } this.snow.geometry.attributes.position.needsUpdate = true;
    // fireworks
    this.nextFw = (this.nextFw ?? 1) - dt; if (this.fireRate > 0 && this.nextFw <= 0) { this.firework(); this.nextFw = rnd(0.5, 1.5) / this.fireRate; }
    this.flash.intensity *= Math.exp(-dt * 5);
    for (const b of this.bursts) { if (b.t > 2.2) { b.m.material.opacity = 0; continue; } b.t += dt; const dr = Math.exp(-dt * 1.1); for (let i = 0; i < b.N * 3; i += 3) { b.vel[i] *= dr; b.vel[i + 1] = b.vel[i + 1] * dr - 3.4 * dt; b.vel[i + 2] *= dr; b.pos[i] += b.vel[i] * dt; b.pos[i + 1] += b.vel[i + 1] * dt; b.pos[i + 2] += b.vel[i + 2] * dt; } b.m.geometry.attributes.position.needsUpdate = true; b.m.material.opacity = Math.max(0, 1 - b.t / 2.1); }
    this.renderer.render(this.scene, this.camera);
  }
}
