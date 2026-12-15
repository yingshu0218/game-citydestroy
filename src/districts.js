import { S, V, rnd, clamp } from "./core.js";

// The playable waterfront runs north-south and bends inland. Make ten
// decks of occupied city blocks, then draw from each before the next cycle.
export function districtOf({ x, z }) {
  const band = clamp(Math.floor((z + 840) / 228), 0, 4);
  return 2 * band + (x < (band === 0 ? -164 : -244) ? 0 : 1);
}
export function shuffled(list) {
  const result = list.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export class Districts {
  constructor() {
    this.decks = Array.from({ length: 10 }, () => []);
    for (const b of S.houses)
      if (b.style !== "beacon") this.decks[districtOf(b)].push(b);
    this.cycles = new Map();
    this.used = new Set();
    this.previous = [];
  }
  pick(focus = null, onScreen = false, track = "") {
    // Independent shuffles, one shared history for simultaneous visual tracks.
    let cycle = this.cycles.get(track);
    if (!cycle?.length) {
      cycle = shuffled(this.decks.map((_, i) => i));
      this.cycles.set(track, cycle);
    }
    let index = cycle.length - 1;
    if (focus) {
      const region = districtOf(focus);
      const at = cycle.indexOf(region);
      if (at >= 0) index = at;
    }
    const district = cycle.splice(index, 1)[0];
    const deck = this.decks[district];
    // Maximise separation between recent bursts, with a different shuffle
    // on every play. A location selected by the player influences this deck
    // only. Other districts retain their own independent samples.
    let score = -Infinity,
      winner;
    for (const b of deck) {
      let nearest = 164,
        recent = 267;
      for (let j = this.previous.length - 1; j >= 0; j--) {
        const p = this.previous[j],
          d = Math.hypot(p.x - b.x, p.z - b.z);
        nearest = Math.min(nearest, d);
        if (this.previous.length - j <= 6) recent = Math.min(recent, d);
      }
      let s =
        Math.min(nearest, 99) * 0.72 +
        Math.min(recent, 245) * 0.23 +
        rnd(0, 51);
      if (this.used.has(b)) s -= 800;
      if (!b.top) s -= 1800;
      if (focus && district === districtOf(focus)) {
        const d = Math.hypot(b.x - focus.x, b.z - focus.z);
        s += Math.max(0, 227 - d) * 0.75;
        if (onScreen) {
          const ndc = V(b.x, b.top, b.z).project(S.camera);
          if (
            ndc.z > 0 &&
            ndc.z < 1 &&
            Math.abs(ndc.x) < 0.91 &&
            ndc.y > -0.6 &&
            ndc.y < 0.77
          )
            s += 125;
        }
      }
      if (s > score) {
        winner = b;
        score = s;
      }
    }
    const b = winner;
    this.used.add(b);
    const x = b.x + rnd(-0.32, 0.32) * b.w,
      z = b.z + rnd(-0.32, 0.32) * b.d;
    const point = { x, z, district, track };
    this.previous.push(point);
    return point;
  }
}
