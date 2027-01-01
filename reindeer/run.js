// How taps turn into speed. Shared by phones, bots and tests.
// Steady tapping is efficient. Going all out is faster, but heat builds and the reindeer stumbles.
export class Runner {
  constructor() { this.rate = 0; this.heat = 0; this.stumble = 0; this.stumbles = 0; }
  tap() { if (this.stumble > 0) return false; this.rate += 1 / 0.6; return true; }
  step(dt) {
    this.rate *= Math.exp(-dt / 0.6);
    if (this.stumble > 0) { this.stumble -= dt; this.rate = 0; if (this.stumble <= 0) { this.stumble = 0; this.heat = 0.35; } return 0.15; }
    this.heat = this.rate > 7 ? this.heat + (this.rate - 7) * 0.11 * dt : Math.max(0, this.heat - 0.28 * dt);
    if (this.heat >= 1) { this.heat = 1; this.stumble = 1.4; this.stumbles++; return 0.15; }
    return this.rate < 0.4 ? 0 : Math.min(1.35, 0.15 + this.rate * 0.13);
  }
}
export const PLACE_POINTS = [10, 8, 7, 6, 5, 4, 3, 2];
// up to 8 racers: 10, 8, 7… With a bigger field, every racer you beat is worth a point and the winner gets 2 extra.
export const pointsFor = (place, final, n = 8) => (n > 8 ? n - place + 1 + (place === 1 ? 2 : 0) : PLACE_POINTS[place - 1] || 1) * (final ? 2 : 1);
export const UNITS = 6.2;                                            // track units per second at speed 1
export const raceLength = (r, total) => Math.round(UNITS * (16 + 14 * (r - 1) / Math.max(1, total - 1)));   // about 16 s, growing to 30 s
// speed travels to the host as a number from 0 to 27 plus a tiny counter, so repeats still count as "I'm here"
export const pack = (v, stumbling, seq) => Math.round(v * 20 * 10) / 10 + (seq % 40) / 1000 + (stumbling ? 30 : 0);
export const unpack = n => { const s = n >= 30, q = s ? n - 30 : n; return { v: Math.min(1.35, Math.max(0, q / 20)), stumble: s }; };
