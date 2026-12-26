// The Drop: board layout + ball physics (runs on the host screen only).
export const SCORE_BY_DIST = [5, 4, 3, 2, 1];
export const BALL_R = 0.27, PEG_R = 0.09, BIN_TOP = 0.9, DIV_HALF = 0.05;
const G = 15, REST = 0.52, MAX_V = 16;

export function pointsFor(pick, landed) {
  if (pick == null || pick < 0) return 0;
  return SCORE_BY_DIST[Math.abs(pick - landed)] || 0;
}

// Board grows every round: more slots and (mostly) more rows, so drops last longer.
export function roundLayout(round, total = 15) {
  const t = total > 1 ? (round - 1) / (total - 1) : 0;
  const slots = 7 + Math.round(t * 8);
  const rows = 6 + Math.round(t * 16);
  const rowGap = 0.9, pegY0 = 1.75;
  const pegs = [];
  for (let j = 0; j < rows; j++) {
    const y = pegY0 + j * rowGap;
    if (j % 2 === 0) for (let i = 1; i < slots; i++) pegs.push({ x: i, y, r: PEG_R });
    else {
      // rounded bumpers on the walls keep the ball from wedging at the edges
      pegs.push({ x: -0.15, y, r: 0.5, bumper: true });
      for (let i = 1; i < slots - 1; i++) pegs.push({ x: i + 0.5, y, r: PEG_R });
      pegs.push({ x: slots + 0.15, y, r: 0.5, bumper: true });
    }
  }
  const pegCount = pegs.length;
  for (let i = 1; i < slots; i++) pegs.push({ x: i, y: BIN_TOP, r: DIV_HALF + 0.01, cap: true });
  const top = pegY0 + (rows - 1) * rowGap;
  return { round, slots, rows, rowGap, pegY0, pegs, pegCount, top, armY: top + 1.5, binTop: BIN_TOP };
}

export class DropSim {
  constructor(L, x0) {
    this.L = L;
    this.x = Math.min(L.slots - 0.45, Math.max(0.45, x0));
    this.y = L.armY - 0.5;
    this.vx = (Math.random() - 0.5) * 0.5; this.vy = 0;
    this.t = 0; this.still = 0; this.done = false; this.slot = -1; this.bin = -1;
  }
  step(dt, onHit) {
    if (this.done) return;
    const L = this.L, S = L.slots;
    this.t += dt;
    this.vy -= G * dt;
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > MAX_V) { this.vx *= MAX_V / sp; this.vy *= MAX_V / sp; }
    this.x += this.vx * dt; this.y += this.vy * dt;
    // side walls
    if (this.x < BALL_R) { this.x = BALL_R; this.vx = Math.abs(this.vx) * 0.5; }
    if (this.x > S - BALL_R) { this.x = S - BALL_R; this.vx = -Math.abs(this.vx) * 0.5; }
    // pegs + divider caps
    if (this.y > L.binTop - 0.4) {
      const pegs = L.pegs;
      for (let k = 0; k < pegs.length; k++) {
        const p = pegs[k], dy = this.y - p.y;
        const rr = BALL_R + p.r;
        if (dy > rr || dy < -rr) continue;
        const dx = this.x - p.x, d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        this.x = p.x + nx * rr; this.y = p.y + ny * rr;
        const vn = this.vx * nx + this.vy * ny;
        if (vn < 0) {
          this.vx -= (1 + REST) * vn * nx; this.vy -= (1 + REST) * vn * ny;
          this.vx += (Math.random() - 0.5) * 0.7;
          if (onHit && vn < -0.8) onHit(k, -vn);
        }
      }
    }
    // inside a bin
    if (this.y < L.binTop) {
      if (this.bin < 0) this.bin = Math.min(S - 1, Math.max(0, Math.floor(this.x)));
      const lo = this.bin + DIV_HALF + BALL_R, hi = this.bin + 1 - DIV_HALF - BALL_R;
      if (this.x < lo) { this.x = lo; this.vx = Math.abs(this.vx) * 0.4; }
      if (this.x > hi) { this.x = hi; this.vx = -Math.abs(this.vx) * 0.4; }
      if (this.y < BALL_R) {
        this.y = BALL_R;
        if (this.vy < -1.2 && onHit) onHit(-1, -this.vy);
        this.vy = this.vy < -1.2 ? -this.vy * 0.35 : 0;
        this.vx *= 0.7;
      }
    } else this.bin = -1;
    // settle / anti-stuck
    if (Math.hypot(this.vx, this.vy) < 0.35) this.still += dt; else this.still = 0;
    if (this.bin >= 0 && this.y <= BALL_R + 0.02 && this.still > 0.25) this.finish();
    else if (this.bin < 0 && this.still > 0.4) { this.vx += (Math.random() < 0.5 ? -1 : 1) * 1.2; this.still = 0; }
    if (this.t > 45) this.finish();
  }
  finish() {
    this.done = true;
    this.slot = this.bin >= 0 ? this.bin : Math.min(this.L.slots - 1, Math.max(0, Math.floor(this.x)));
  }
}
