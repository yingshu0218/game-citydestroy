import { S, T, U, uniform, V, road, clamp, surfaceHeight } from "./core.js";

// The grid follows the curving boulevard. Each cell covers 4 x 4 metres.
// Rows run from south (left when viewed from the bay) to north.
export const rows = 80,
  columns = 44,
  cell = 4,
  edge = 20,
  width = 320;
export const gateZ = (i) => 128 - i * 64;
export const rowZ = (i) => 158 - i * cell;
export const sector = (j) => j >> 4;
export const clockStep = 1 / 30;
const n = rows * columns;
const arr = (size = n) => new Float32Array(size);
export const zoneNames = ["南湾", "骑楼", "钟楼", "花园", "灯塔"];
export const goal = 80;
const profile = new T.DataTexture(
  new Uint8Array(4 * rows),
  rows,
  1,
  T.RGBAFormat,
);
profile.magFilter = profile.minFilter = T.LinearFilter;
profile.needsUpdate = true;
U.tidalLobes = uniform(profile);
U.tidalFront = uniform(new T.Vector4(-800, -800, -800, -800));
U.tidalStrength = uniform(0);
const gateTime = 1.95;
function smooth(lo, hi, x) {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

// Each pulse has a broad trailing shoulder and a trough on its seaward run-in.
// The sea shader, hulls and water entering the streets share this profile.
export function envelope(x) {
  if (x < -77 || x > 93) return 0;
  return (
    smooth(-24, 0, x) * (1 - smooth(0, 93, x)) -
    0.082 * smooth(-77, -51, x) * (1 - smooth(-51, -24, x))
  );
}
export function tidePulse(x, z, s = S.surge) {
  if (!s || !s.gain || Math.abs(z) >= 160) return 0;
  const u = clamp((160 - z) / 4 - 0.5, 0, rows - 1),
    j = Math.floor(u),
    k = Math.min(rows - 1, j + 1);
  const a =
    x - road(z) - 20 + 3.1 * Math.sin(z * 0.074) + 1.4 * Math.sin(z * 0.213);
  const bytes = profile.image.data;
  let y = 0;
  for (let i = 0; i < s.peaks.length; i++) {
    const f = envelope(a - s.fronts[i]);
    if (f !== 0)
      y += f * (bytes[4 * j + i] * (1 - u + j) + bytes[4 * k + i] * (u - j));
  }
  return y * (9 / 255) * s.gain * smooth(-2.5, 0, x - road(z) - 20);
}
export function surgeCell(x, z) {
  const i = Math.floor((edge + road(z) - x) / cell);
  if (i < 0 || i >= columns || z <= -160 || z > 160) return -1;
  return Math.floor((160 - z) / cell) * columns + i;
}
export function floodDepth(x, z, s = S.surge) {
  if (!s || !s.peakDepth) return 0;
  const i = surgeCell(x, z);
  return i >= 0 ? s.h[i] : 0;
}

// A fresh layout for each round. The two strongest crests never remain
// over the same pair of gates in consecutive waves.
function schedule(rand) {
  const order = [0, 1, 2, 3, 4];
  for (let i = 4; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return [
    [6.5, 5.6, 1.3, 1.1, 1.6],
    [1.6, 1.3, 7.15, 6.6, 2.4],
    [6.9, 3.7, 1.4, 1.9, 7.9],
    [1.6, 6.8, 7.1, 1.9, 1.4],
  ].map((levels) => order.map((i) => levels[i]));
}
function lobes(s) {
  const bytes = profile.image.data;
  bytes.fill(0);
  for (let j = 0; j < rows; j++) {
    const z = rowZ(j);
    for (let i = 0; i < s.peaks.length; i++) {
      let h = 0;
      for (let k = 0; k < 5; k++) {
        const d = (z - gateZ(k)) / 29;
        h += s.peaks[i][k] * Math.exp(-d * d * 1.04);
      }
      h *=
        smooth(0, 21, 160 - Math.abs(z)) *
        (0.97 + 0.026 * Math.sin(0.28 * z + i * 5));
      bytes[4 * j + i] = Math.round(clamp(h / 9, 0, 1) * 255);
    }
  }
  profile.needsUpdate = true;
}
export function clearSurge() {
  S.surge?.view?.destroy();
  S.surge = null;
  U.tidalStrength.value = 0;
  U.tidalFront.value.set(-800, -800, -800, -800);
}
export function newSurge(challenge = true, rand = Math.random) {
  clearSurge();
  const s = (S.surge = {
    phase: challenge ? "ready" : "active",
    challenge,
    played: challenge,
    amplitude: challenge ? 1 : 1.94,
    time: 0,
    debt: 0,
    round: 0,
    timing: challenge ? [9, 22, 35, 40] : [7],
    duration: challenge ? 52 : 29,
    peaks: challenge ? schedule(rand) : [[5.9, 8.35, 7.6, 8.9, 6.4]],
    fronts: [-800, -800, -800, -800],
    gain: 0,
    selected: [],
    gates: arr(5),
    forecasts: arr(5),
    h: arr(),
    qx: arr(),
    qz: arr(),
    out: arr(),
    change: arr(),
    barrier: new Uint8Array(n),
    current: arr(rows),
    pressure: arr(rows),
    inflow: arr(rows),
    depths: arr(5),
    maxEver: arr(5),
    peakDepth: 0,
    maxRoad: 0,
    loss: 0,
    score: 100,
    injected: 0,
    drained: 0,
    ticks: 0,
    fxDebt: 0,
    roar: 0,
    pan: 0,
    impacts: new Map(),
    washed: 0,
    bent: 0,
    facades: 0,
    wetBuildings: new Set(),
    brokenBuildings: new Set(),
    openings: 0,
    walls: [],
    collapsed: 0,
    firstHeight: new Map(),
    loaded: new Map(),
    spray: [],
    nextImpact: 0,
    floodedVehicles: 0,
  });
  lobes(s);
  for (let j = 0; j < rows; j++) {
    const z = rowZ(j);
    for (let i = 10; i < columns; i++) {
      const x = road(z) + edge - (i + 0.5) * cell;
      if (!S.grid || surfaceHeight(x, z) <= 0.45) continue;
      const n = j * columns + i;
      // Capture the actual footprint. A surviving roof above a missing
      // ground-level bay must not keep acting like a watertight wall.
      const b = S.grid
        .get((Math.floor(x / 32) + 64) * 2048 + Math.floor(z / 32))
        ?.find(
          (b) =>
            b.top > 0 &&
            !b.removed &&
            Math.abs(x - b.x) < b.w * 0.5 &&
            Math.abs(z - b.z) < b.d * 0.5,
        );
      if (b?.structure && !b.structure.occupiedAt(x, z)) continue;
      s.barrier[n] = 1;
      if (b) {
        const faces = [];
        if (i > 1) faces.push([n - 1, n - 2, -1, 0]);
        if (i < columns - 2) faces.push([n + 1, n + 2, 1, 0]);
        if (j > 1) faces.push([n - columns, n - columns * 2, 0, -1]);
        if (j < rows - 2) faces.push([n + columns, n + columns * 2, 0, 1]);
        s.walls.push({ n, x, z, b, faces, load: 0, peak: 0 });
      }
    }
  }
  setForecast(s);
  return s;
}
export function startSurge() {
  const s = S.surge;
  if (s?.phase !== "ready") return false;
  s.phase = "active";
  return true;
}
export function toggleGate(i) {
  const s = S.surge;
  if (
    !s?.challenge ||
    s.phase === "result" ||
    !Number.isInteger(i) ||
    i < 0 ||
    i > 4
  )
    return false;
  const j = s.selected.indexOf(i);
  if (j !== -1) s.selected.splice(j, 1);
  else {
    if (s.selected.length >= 2) s.selected.shift();
    s.selected.push(i);
  }
  const z = gateZ(i);
  S.playSound?.("steel", V(road(z) + edge, 1, z), 1.08);
  return true;
}
function setForecast(s) {
  const levels = s.peaks[s.round];
  for (let i = 0; i < 5; i++)
    s.forecasts[i] = Math.max(0, levels[i] + S.tide - 2.14);
}
function tideStep(s, dt) {
  s.time += dt;
  const t = s.time;
  if (
    s.round < s.peaks.length - 1 &&
    t >= s.timing[s.round] + (s.round === 2 ? 2.12 : 4.2)
  )
    s.round++;
  setForecast(s);
  s.gain =
    s.amplitude *
    smooth(0, 1, t) *
    (1 - smooth(s.duration - 5, s.duration - 2, t));
  for (let k = 0; k < s.timing.length; k++)
    s.fronts[k] = (s.timing[k] - t) * 21;
  U.tidalFront.value.set(...s.fronts);
  U.tidalStrength.value = s.gain;
  const eta = s.timing[s.round] - t;
  if (s.call !== s.round && eta <= 2.8) {
    s.call = s.round;
    const idx = s.forecasts.indexOf(Math.max(...s.forecasts));
    const at = gateZ(idx);
    S.playSound?.("seaRoll", V(road(at) + 63, 4, at), 1.29);
  }
  moveGates(s, dt);
}
function moveGates(s, dt) {
  for (let i = 0; i < 5; i++) {
    // The pair of actuators shares capacity. At no point do three full
    // barriers remain raised while one of the selected gates is moving.
    const delta = dt / gateTime;
    s.gates[i] = clamp(
      s.gates[i] + (s.selected.includes(i) ? delta : -delta),
      0,
      1,
    );
  }
  const total = s.gates.reduce((a, b) => a + b, 0);
  if (total > 2) for (let i = 0; i < 5; i++) s.gates[i] *= 2 / total;
}
export function gateHeight(s, i) {
  return 6.65 * s.gates[i];
}
// An impermeable face has zero outgoing flux. Measure the incoming
// momentum one face upstream and the head of water banked against it.
// Integrate with the fixed water clock, independently of render rate.
function bankPressure(s, dt) {
  const { h, qx, qz } = s;
  for (const wall of s.walls) {
    const { n, b, x, z } = wall;
    if (!s.barrier[n]) continue;
    if (!b.top || b.removed || (b.structure && !b.structure.occupiedAt(x, z))) {
      s.barrier[n] = 0;
      if (s.wetBuildings.has(b)) s.openings++;
      continue;
    }
    let stress = 0,
      depth = 0,
      speed = 0,
      dx = 0,
      dz = 0;
    for (const [wet, up, u, v] of wall.faces) {
      const d = h[wet];
      if (d < 0.22) continue;
      const q = u ? (u < 0 ? qx[up] : -qx[wet]) : v < 0 ? qz[up] : -qz[wet];
      const incoming = clamp(q / Math.max(0.15, h[up], d * 0.35), 0, 10);
      const load = d * (0.51 * d + 0.073 * incoming * incoming) - 0.044;
      if (load <= stress) continue;
      stress = load;
      depth = d;
      speed = incoming;
      dx = u;
      dz = v;
    }
    if (!stress) continue;
    wall.load += stress * dt;
    if (stress > wall.peak) {
      wall.peak = stress;
      wall.depth = depth;
      wall.speed = speed;
      wall.dx = dx;
      wall.dz = dz;
    }
    if (wall.load >= 0.21) {
      if (!s.loaded.has(b)) s.loaded.set(b, new Set());
      s.loaded.get(b).add(wall);
    }
  }
}
function gridStep(s, dt) {
  const { h, qx, qz, out, change, barrier } = s;
  const factor = dt / cell;
  const decay = Math.exp(-0.24 * dt);
  change.fill(0);
  out.fill(0);
  // Height gradients accelerate water through shared faces. Limit each
  // donor's total flux before applying any transfer; dry cells stay dry.
  const link = (idx, other, q, carry = 0) => {
    if (barrier[other] || barrier[idx] || (h[idx] === 0 && h[other] === 0)) {
      q[idx] = 0;
      return;
    }
    const a = h[idx],
      b = h[other];
    const v =
      q[idx] * decay +
      (a - b) * 9.81 * factor * Math.max(a, b) +
      (carry > 0 ? (carry * a - q[idx]) * dt * 2.35 : 0);
    const f = clamp(v, -b * 10, a * 10);
    q[idx] = f;
    if (f > 0) out[idx] += f;
    else out[other] -= f;
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0, k = j * columns; i < columns; i++, k++) {
      if (i < columns - 1)
        link(
          k,
          k + 1,
          qx,
          s.current[j] * Math.max(0.19, 1 - i * cell * 0.005625),
        );
      if (j < rows - 1) link(k, k + columns, qz);
    }
  }
  for (let k = 0; k < n; k++)
    out[k] = out[k] > 0 ? Math.min(1, h[k] / (out[k] * factor)) : 1;
  const transfer = (idx, other, q) => {
    const vol = q[idx] * (q[idx] >= 0 ? out[idx] : out[other]) * factor;
    change[idx] -= vol;
    change[other] += vol;
  };
  let energy = 0,
    center = 0;
  for (let j = 0; j < rows; j++) {
    const z = rowZ(j),
      k = j * columns,
      g = sector(j);
    const head = Math.max(0, tidePulse(road(z) + edge, z, s) + S.tide - 2.14);
    const wall = gateHeight(s, g);
    const rise = Math.max(0, head - Math.max(wall, h[k] * 0.77));
    const input = rise * Math.sqrt(rise) * 3.27;
    s.current[j] = Math.max(
      s.current[j] * Math.exp(-0.156 * dt),
      Math.sqrt(21 * rise),
    );
    s.pressure[j] = head;
    s.inflow[j] = input;
    s.injected += input * dt * cell;
    change[k] += input * factor;
    center += head * z;
    energy += head;
    for (let i = 0; i < columns; i++) {
      if (i < columns - 1 && qx[k + i]) transfer(k + i, k + i + 1, qx);
      if (j < rows - 1 && qz[k + i]) transfer(k + i, k + i + columns, qz);
    }
  }
  s.roar = clamp(energy / 86, 0, 1.5);
  s.pan = energy > 0 ? center / energy : 0;
  let max = 0,
    exposure = 0;
  s.depths.fill(0);
  for (let j = 0; j < rows; j++) {
    const g = sector(j);
    for (let i = 0, k = j * columns; i < columns; i++, k++) {
      const fill = Math.max(0, h[k] + change[k]);
      if (!fill) {
        h[k] = 0;
        continue;
      }
      const street = i >= 2 && i < 8;
      // Surface drainage, runoff beyond the district, and backwash.
      const drain =
        0.088 +
        (i === columns - 1 ? 0.89 : 0) +
        (j === 0 || j === rows - 1 ? 0.38 : 0) +
        (i === 0 && !s.pressure[j] && s.gates[g] < 0.12 ? 0.68 : 0);
      const lost = Math.min(fill, (fill * drain + 0.006) * dt);
      const depth = (h[k] = fill - lost);
      s.drained += lost * cell * cell;
      max = Math.max(max, depth);
      if (street) {
        exposure += clamp((depth - 0.14) / 0.78, 0, 1);
        s.depths[g] = Math.max(s.depths[g], depth);
        s.maxEver[g] = Math.max(s.maxEver[g], depth);
        s.maxRoad = Math.max(s.maxRoad, depth);
      }
    }
  }
  s.peakDepth = max;
  if (max > 0.22) bankPressure(s, dt);
  if (s.phase === "active") {
    s.loss += ((dt * exposure) / (rows * 6)) * 17;
    s.score = Math.max(0, 100 - Math.round(s.loss));
  }
  s.ticks++;
}
export function stepSurge(dt) {
  const s = S.surge;
  if (!s) return;
  if (s.phase === "ready") {
    // Players can raise and inspect the panels before starting the clock.
    setForecast(s);
    moveGates(s, dt);
    return;
  }
  s.debt += dt;
  while (s.debt + 1e-8 >= clockStep) {
    s.debt -= clockStep;
    if (s.phase === "active") tideStep(s, clockStep);
    gridStep(s, clockStep);
    if (s.phase === "active" && s.time + 1e-7 >= s.duration) {
      s.phase = s.challenge ? "result" : "drain";
      s.endTime = S.time;
      s.gain = 0;
      s.selected = [];
      U.tidalStrength.value = 0;
    }
    if (s.phase !== "active") {
      for (let i = 0; i < 5; i++)
        s.gates[i] = Math.max(0, s.gates[i] - clockStep / gateTime);
      if (!s.challenge && s.peakDepth < 0.0005) {
        clearSurge();
        return;
      }
    }
  }
}
