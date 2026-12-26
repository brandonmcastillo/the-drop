// 3D stage: winter scene, the peg board, Santa's arm, the ornament, avatar stacks.
import * as THREE from 'three';
import { BALL_R, PEG_R, BIN_TOP } from './physics.js';

const GROUND_Y = -9;
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function disposeTree(o) { o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) { const ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach(x => { if (x.map && !x.map.userData.keep) x.map.dispose(); if (!x.userData.keep) x.dispose(); }); } }); }

export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
    const s = this.scene = new THREE.Scene();
    s.background = canvasTex(16, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#040b1f'); gr.addColorStop(0.55, '#0d2547'); gr.addColorStop(1, '#3a6a94'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    s.fog = new THREE.Fog(0x16335a, 45, 190);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
    s.add(new THREE.HemisphereLight(0xcfe4ff, 0x20324d, 1.7));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(8, 22, 18); s.add(sun);
    const rim = new THREE.DirectionalLight(0x7fb7ff, 0.7); rim.position.set(-12, 6, -8); s.add(rim);
    this.time = 0; this.mode = 'overview'; this.cy = 6; this.dist = 30; this.stackDepth = 2; this.pulses = []; this.pegMeshes = []; this.avatars = []; this.L = null;
    this.mats = this.makeMaterials();
    this.buildEnvironment(); this.buildSnow();
    this.world = new THREE.Group(); s.add(this.world);
    this.boardGroup = null; this.avatarGroup = new THREE.Group(); this.world.add(this.avatarGroup);
    this.buildBall(); this.buildArm();
    this.resize(); window.addEventListener('resize', () => this.resize());
  }

  makeMaterials() {
    const keep = m => { m.userData.keep = true; if (m.map) m.map.userData.keep = true; return m; };
    const candy = canvasTex(64, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#d7263d'; for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + 64, 64); g.lineTo(i + 64, 64); g.fill(); } });
    candy.wrapS = candy.wrapT = THREE.RepeatWrapping;
    const S = (o) => keep(new THREE.MeshStandardMaterial(o));
    return {
      candyTex: candy,
      gold: S({ color: 0xffc94d, metalness: 0.85, roughness: 0.28, emissive: 0x4a3000, emissiveIntensity: 0.35 }),
      silver: S({ color: 0xe8f1ff, metalness: 0.85, roughness: 0.25, emissive: 0x18243a, emissiveIntensity: 0.3 }),
      red: S({ color: 0xc81d2d, roughness: 0.55 }), white: S({ color: 0xffffff, roughness: 0.95 }), green: S({ color: 0x0f5a3a, roughness: 0.8 }),
      panel: S({ color: 0x0c3b2c, roughness: 0.9, metalness: 0.05 }), mitten: S({ color: 0x1c7a45, roughness: 0.9 }),
      ball: S({ color: 0xe01b2f, metalness: 0.55, roughness: 0.18, emissive: 0x5a0008, emissiveIntensity: 0.45 }),
      snow: S({ color: 0xeaf3ff, roughness: 1 }), pine: S({ color: 0x14553a, roughness: 1 }),
      bulbs: [0xff3b3b, 0x4cff7a, 0xffd23b, 0x4cc3ff].map(c => keep(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.5, roughness: 0.4 }))),
    };
  }

  buildEnvironment() {
    const s = this.scene, m = this.mats, env = new THREE.Group(); s.add(env);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 500), m.snow); ground.rotation.x = -Math.PI / 2; ground.position.set(0, GROUND_Y, -120); env.add(ground);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff4cf, fog: false })); moon.position.set(-70, 62, -220); env.add(moon);
    const mount = new THREE.MeshStandardMaterial({ color: 0x9fb9d6, roughness: 1, flatShading: true });
    for (let i = 0; i < 9; i++) { const h = 34 + Math.random() * 30, c = new THREE.Mesh(new THREE.ConeGeometry(h * 0.9, h, 6), mount); c.position.set(-200 + i * 50 + Math.random() * 20, GROUND_Y + h / 2 - 2, -210 - Math.random() * 40); c.rotation.y = Math.random() * 3; env.add(c); }
    const tiers = [new THREE.ConeGeometry(1, 1.5, 8), new THREE.ConeGeometry(0.78, 1.3, 8), new THREE.ConeGeometry(0.52, 1.1, 8)], cap = new THREE.ConeGeometry(0.3, 0.5, 8);
    for (let i = 0; i < 46; i++) {
      const t = new THREE.Group(), sc = 2.2 + Math.random() * 3.2, side = i % 2 ? 1 : -1;
      tiers.forEach((g, k) => { const c = new THREE.Mesh(g, m.pine); c.position.y = 0.75 + k * 0.85; t.add(c); });
      const top = new THREE.Mesh(cap, m.snow); top.position.y = 3.05; t.add(top);
      const z = -14 - Math.random() * 110; t.position.set(side * (14 + Math.random() * 70) + (z < -60 ? (Math.random() - 0.5) * 60 : 0), GROUND_Y, z); t.scale.setScalar(sc); env.add(t);
    }
  }

  buildSnow() {
    const N = 4200, pos = new Float32Array(N * 3), sp = this.snowSpeed = new Float32Array(N), ph = this.snowPhase = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 110; pos[i * 3 + 1] = GROUND_Y + Math.random() * 62; pos[i * 3 + 2] = -70 + Math.random() * 115; sp[i] = 1.1 + Math.random() * 2.2; ph[i] = Math.random() * 6.28; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 0.42, transparent: true, depthWrite: false, opacity: 0.9, sizeAttenuation: true, fog: false }));
    this.snow.frustumCulled = false; this.scene.add(this.snow);
  }

  buildBall() {
    const m = this.mats, b = this.ball = new THREE.Group();
    const orb = this.orb = new THREE.Group(); b.add(orb);
    orb.add(new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), m.ball));
    const band = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 0.99, 0.022, 8, 40), m.gold); band.rotation.x = Math.PI / 2; orb.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.1, 12), m.gold); cap.position.y = BALL_R; orb.add(cap);
    this.ballLight = new THREE.PointLight(0xff5a4a, 6, 7, 1.6); this.ballLight.position.z = 0.9; b.add(this.ballLight);
    b.position.z = 0.02; this.world.add(b);
  }

  buildArm() {
    const m = this.mats, a = this.arm = new THREE.Group(), add = (geo, mat, x, y, z = 0) => { const k = new THREE.Mesh(geo, mat); k.position.set(x, y, z); a.add(k); return k; };
    add(new THREE.BoxGeometry(0.8, 0.34, 0.6), m.gold, 0, 1.15);
    add(new THREE.CylinderGeometry(0.25, 0.31, 1.0, 20), m.red, 0, 0.58);
    add(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20), m.white, 0, 0.02);
    const hand = this.hand = new THREE.Group(); hand.position.y = -0.2; a.add(hand);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.31, 20, 14), m.mitten); palm.scale.set(1, 0.85, 0.9); hand.add(palm);
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), m.mitten); thumb.position.set(0.28, 0.02, 0.1); hand.add(thumb);
    a.position.z = 0.02; this.armLift = 0; this.world.add(a);
  }

  buildBoard(L) {
    if (this.boardGroup) { this.world.remove(this.boardGroup); disposeTree(this.boardGroup); }
    this.clearAvatars();
    const m = this.mats, S = L.slots, g = this.boardGroup = new THREE.Group(), H = L.armY + 3.1; this.L = L;
    this.world.position.x = -S / 2; this.world.add(g);
    const add = (geo, mat, x, y, z = 0) => { const k = new THREE.Mesh(geo, mat); k.position.set(x, y, z); g.add(k); return k; };
    add(new THREE.BoxGeometry(S + 0.7, H + 0.3, 0.2), m.panel, S / 2, H / 2 - 0.15, -0.42);
    const postH = H - GROUND_Y, tex = m.candyTex.clone(); tex.userData = {}; tex.needsUpdate = true; tex.repeat.set(2, postH * 0.9);
    const candy = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
    for (const x of [-0.33, S + 0.33]) add(new THREE.CylinderGeometry(0.24, 0.24, postH, 16), candy, x, GROUND_Y + postH / 2, 0);
    const rail = add(new THREE.CylinderGeometry(0.09, 0.09, S + 0.9, 12), m.gold, S / 2, L.armY + 1.15, 0.02); rail.rotation.z = Math.PI / 2;
    add(new THREE.BoxGeometry(S + 0.9, 0.16, 0.9), m.red, S / 2, -0.08, 0);
    for (let i = 1; i < S; i++) { add(new THREE.BoxGeometry(0.1, BIN_TOP, 0.7), m.white, i, BIN_TOP / 2, 0); add(new THREE.SphereGeometry(0.075, 12, 8), m.gold, i, BIN_TOP, 0.2); }
    // slot numbers
    for (let i = 0; i < S; i++) {
      const t = canvasTex(128, 128, (c) => { c.fillStyle = i % 2 ? '#0f5a3a' : '#a3162a'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#ffe28a'; c.font = `800 ${i > 8 ? 66 : 84}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), 64, 70, 92); });
      add(new THREE.PlaneGeometry(0.9, BIN_TOP), new THREE.MeshBasicMaterial({ map: t }), i + 0.5, BIN_TOP / 2, -0.31);
    }
    // pegs
    const pegGeo = new THREE.CylinderGeometry(PEG_R, PEG_R, 0.62, 14), tipGeo = new THREE.SphereGeometry(PEG_R, 12, 8), bumpGeo = new THREE.SphereGeometry(0.5, 24, 16);
    this.pegMeshes = L.pegs.map((p, k) => {
      if (p.cap) return null;
      if (p.bumper) { const b = add(bumpGeo, m.red, p.x, p.y, -0.05); b.scale.z = 0.7; return b; }
      const row = Math.round((p.y - L.pegY0) / L.rowGap), mat = row % 2 ? m.silver : m.gold, grp = new THREE.Group();
      const cyl = new THREE.Mesh(pegGeo, mat); cyl.rotation.x = Math.PI / 2; grp.add(cyl);
      const tip = new THREE.Mesh(tipGeo, mat); tip.position.z = 0.31; grp.add(tip);
      grp.position.set(p.x, p.y, 0); g.add(grp); return grp;
    });
    this.pulses = new Float32Array(L.pegs.length);
    // sign
    const sign = canvasTex(1024, 256, (c) => { c.fillStyle = '#7d0f1e'; c.fillRect(0, 0, 1024, 256); c.strokeStyle = '#ffd166'; c.lineWidth = 14; c.strokeRect(10, 10, 1004, 236); c.fillStyle = '#fff6da'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 132px Georgia,serif'; c.fillText('THE DROP', 512, 108); c.fillStyle = '#ffd166'; c.font = '700 44px Georgia,serif'; c.fillText('✦  H O L I D A Y   E D I T I O N  ✦', 512, 204); });
    const sw = Math.min(S + 0.4, 7.2); add(new THREE.PlaneGeometry(sw, sw / 4), new THREE.MeshBasicMaterial({ map: sign }), S / 2, L.armY + 2.25, 0.3);
    // fairy lights around the frame
    const bulbGeo = new THREE.SphereGeometry(0.085, 8, 6); let n = 0;
    for (let x = 0; x <= S + 0.01; x += 0.5) add(bulbGeo, m.bulbs[n++ % 4], x, H + 0.1, 0.05);
    for (let y = 0.4; y < H; y += 0.6) { add(bulbGeo, m.bulbs[n++ % 4], -0.33, y, 0.26); add(bulbGeo, m.bulbs[n++ % 4], S + 0.33, y, 0.26); }
    // winning-slot glow
    this.glow = add(new THREE.PlaneGeometry(0.9, BIN_TOP), new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 0.5, BIN_TOP / 2, -0.29);
    this.glowOn = false;
    this.arm.position.y = L.armY;
  }

  setArm(x) { this.arm.position.x = x; }
  releaseArm() { this.armLift = 1; }
  setBall(x, y, vx = 0, dt = 0) { this.ball.position.x = x; this.ball.position.y = y; if (dt) this.orb.rotation.z -= (vx * dt) / BALL_R; else this.orb.rotation.z = 0; }
  pegHit(k) { if (k >= 0 && this.pulses[k] !== undefined) this.pulses[k] = 1; }
  highlightSlot(slot) { this.glow.position.x = slot + 0.5; this.glowOn = true; }
  setView(mode) { this.mode = mode; }

  // entries: [{slot, canvas, points}]
  showAvatars(entries) {
    this.clearAvatars();
    const bySlot = new Map(); entries.forEach(e => { if (!bySlot.has(e.slot)) bySlot.set(e.slot, []); bySlot.get(e.slot).push(e); });
    let deepest = 1.2, order = 0;
    for (const [slot, list] of bySlot) {
      const step = Math.min(0.78, 6.2 / list.length);
      list.forEach((e, k) => {
        const tex = canvasTex(192, 192, (g) => {
          if (!e.points) g.globalAlpha = 0.5;
          g.drawImage(e.canvas, 8, 8, 176, 176); g.globalAlpha = 1;
          if (e.points) { g.fillStyle = e.points >= 5 ? '#ffd166' : '#2dd47a'; g.beginPath(); g.arc(150, 42, 40, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke(); g.fillStyle = '#10241a'; g.font = '900 46px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+' + e.points, 150, 45); }
        });
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, fog: false }));
        const ty = -0.68 - k * step; sp.scale.setScalar(0.98); sp.position.set(slot + 0.5, ty - 4, 0.4 + k * 0.01);
        sp.userData = { ty, delay: 0.25 + order * 0.06, t: 0 }; order++; deepest = Math.max(deepest, -ty + 0.6);
        this.avatarGroup.add(sp); this.avatars.push(sp);
      });
    }
    this.stackDepth = deepest;
  }
  clearAvatars() { for (const sp of this.avatars) { sp.material.map.dispose(); sp.material.dispose(); this.avatarGroup.remove(sp); } this.avatars = []; this.stackDepth = 1.2; if (this.glow) { this.glowOn = false; this.glow.material.opacity = 0; } }

  resize() { const w = window.innerWidth, h = window.innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  frameTarget() {
    const L = this.L; if (!L) return { cy: 6, h: 16 };
    const hForW = (L.slots + 3.4) / this.camera.aspect, lo = -1.3, hi = L.armY + 3.4;
    const clampCy = (cy, h) => (hi - lo <= h ? (lo + hi) / 2 : Math.min(hi - h / 2, Math.max(lo + h / 2, cy)));
    if (this.mode === 'top') { const h = Math.max(hForW, 7.5); return { cy: clampCy(hi, h), h }; }
    if (this.mode === 'follow') { const h = Math.max(hForW, 8.5); return { cy: clampCy(this.ball.position.y - h * 0.08, h), h }; }
    if (this.mode === 'bottom') { const b = -this.stackDepth - 0.6, t = 4.2, h = Math.max(hForW, t - b); return { cy: (b + t) / 2, h }; }
    return { cy: (lo + hi) / 2, h: Math.max(hi - lo, hForW) };
  }

  update(dt) {
    const t = this.time += dt;
    // camera
    const f = this.frameTarget(), k = 1 - Math.exp(-dt * 2.8), want = (f.h / 2) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.2;
    this.cy += (f.cy - this.cy) * k; this.dist += (want - this.dist) * k;
    this.camera.position.set(Math.sin(t * 0.22) * this.dist * 0.07, this.cy + this.dist * 0.05, this.dist);
    this.camera.lookAt(0, this.cy, 0);
    // snow
    const p = this.snow.geometry.attributes.position, a = p.array, sp = this.snowSpeed, ph = this.snowPhase, wind = Math.sin(t * 0.13) * 0.7;
    for (let i = 0, n = sp.length; i < n; i++) { const j = i * 3; a[j + 1] -= sp[i] * dt; a[j] += (Math.sin(t * 0.9 + ph[i]) * 0.5 + wind) * dt;
      if (a[j + 1] < GROUND_Y) { a[j + 1] += 62; a[j] = (Math.random() - 0.5) * 110; } }
    p.needsUpdate = true;
    // twinkle
    this.mats.bulbs.forEach((b, i) => { b.emissiveIntensity = 1.1 + Math.sin(t * 3 + i * 1.7) * 0.8; });
    // peg pulses
    for (let i = 0; i < this.pulses.length; i++) { const v = this.pulses[i]; if (v > 0) { const m = this.pegMeshes[i]; this.pulses[i] = Math.max(0, v - dt * 4); if (m) { const s = 1 + this.pulses[i] * 0.55; m.scale.set(s, s, m.scale.z); } } }
    // arm release wiggle
    if (this.armLift > 0) { this.armLift = Math.max(0, this.armLift - dt * 1.6); }
    this.hand.position.y = -0.2 + Math.sin(this.armLift * Math.PI) * 0.22; this.hand.rotation.z = this.armLift * 0.5;
    // slot glow
    if (this.glow && this.glowOn) this.glow.material.opacity = 0.45 + Math.sin(t * 7) * 0.25;
    // avatars rise into their stacks
    for (const sp of this.avatars) { const u = sp.userData; u.t += dt; const q = Math.min(1, Math.max(0, (u.t - u.delay) / 0.55)), e = 1 - Math.pow(1 - q, 3); sp.position.y = u.ty - 4 * (1 - e); sp.material.opacity = e; }
    this.renderer.render(this.scene, this.camera);
  }
}
