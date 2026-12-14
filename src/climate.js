import { stepSurge, floodDepth } from "./surge.js";
import {
  S,
  U,
  T,
  V,
  clamp,
  mix,
  deg,
  road,
  surfaceHeight,
  uniform,
} from "./core.js";

// Onshore winds at the beach, sheltered air between buildings. Gusts
// cross adjacent blocks instead of shaking every tree at once.
export function gustFactor(x, z, t = S.time) {
  const u = x * 0.036 + z * 0.017 + t * 1.12;
  return (
    1 +
    0.123 * Math.sin(u) +
    0.079 * Math.sin(z * 0.049 - t * 1.55 + x * 0.012) +
    0.047 * Math.sin(u * 2.35)
  );
}
export function exposure(x, y, z) {
  const wind = S.windV;
  const speed = wind.length();
  if (speed < 0.5 || !S.grid) return 1;
  let v = 1;
  const dx = wind.x / speed,
    dz = wind.z / speed;
  for (const d of [9, 20, 35, 52]) {
    const h = surfaceHeight(x - dx * d, z - dz * d);
    if (h > y)
      v = Math.min(
        v,
        1 - clamp((h - y) / (d * 0.56 + 5), 0, 1) * (0.73 - d * 0.006),
      );
  }
  return v;
}
const depthGrid = new Float32Array(6 * 256),
  next = new Float32Array(depthGrid.length);
const waterMap = new T.DataTexture(
  new Uint8Array(6 * 256),
  6,
  256,
  T.RedFormat,
);
waterMap.magFilter = waterMap.minFilter = T.LinearFilter;
waterMap.needsUpdate = true;
U.roadWater = uniform(waterMap);
U.seaFlow = uniform(new T.Vector2(0, 0));
U.seaTime = uniform(0);
U.tide = uniform(0);
U.squall = uniform(0);

const channel = (z) => clamp(Math.floor((z + 672) / 4), 0, 255);
export function roadDepth(x, z) {
  if (z < -672 || z >= 352 || Math.abs(x - road(z)) > 12.98) return 0;
  const n = channel(z);
  const a = clamp(Math.floor((x - road(z)) / 4 + 3), 0, 5);
  return depthGrid[n * 6 + a] + floodDepth(x, z);
}
let waterDebt = 0;
function runoff(dt) {
  const bytes = waterMap.image.data;
  const blocked = new Uint8Array(512);
  for (const a of S.roadObstacles || []) {
    const z = a.pos.z,
      dx = a.pos.x - road(z);
    if (z < -672 || z >= 352 || Math.abs(dx) > 14) continue;
    const edge = dx < 0 ? 0 : 256;
    const extent = Math.max(2.4, (a.size?.z || 0) * 0.47);
    for (let n = channel(z - extent); n <= channel(z + extent); n++)
      blocked[edge + n] = 1;
  }
  const input = (0.004 + S.rain * 0.007 + S.squall * 0.014) * S.rain;
  // Drain towards the kerbs and down the road to intermittent inlets.
  // All transfers remove exactly the volume added to the next cell.
  for (let n = 0; n < 256; n++)
    for (let lane = 0; lane < 6; lane++) {
      const i = n * 6 + lane,
        d = depthGrid[i],
        outer = lane === 0 || lane === 5;
      const clog = blocked[n + (lane < 3 ? 0 : 256)];
      const drain = clog ? 0.018 : outer ? (n % 6 === 1 ? 0.83 : 0.154) : 0.13;
      next[i] = Math.max(
        0,
        d + (input - d * drain - (S.rain < 0.01 ? 0.0017 : 0)) * dt,
      );
    }
  for (let n = 0; n < 256; n++)
    for (let lane = 0; lane < 6; lane++) {
      const i = n * 6 + lane,
        outer = lane === 0 || lane === 5;
      const dest = outer
        ? (n % 6 === 1 ? n : clamp(n + (n % 6 === 0 ? 1 : -1), 0, 255)) * 6 +
          lane
        : i + (lane < 3 ? -1 : 1);
      const q = Math.min(
        next[i],
        Math.max(0, depthGrid[i] - depthGrid[dest] + (outer ? 0.009 : 0.024)) *
          dt *
          (outer ? 0.8 : 0.59),
      );
      next[i] -= q;
      next[dest] += q;
    }
  let deepest = 0;
  for (let i = 0; i < depthGrid.length; i++) {
    const d = (depthGrid[i] = Math.min(0.24, next[i]));
    bytes[i] = Math.round((d / 0.24) * 255);
    deepest = Math.max(deepest, d);
  }
  S.pond = deepest;
  waterMap.needsUpdate = true;
}
export function clearRunoff() {
  depthGrid.fill(0);
  next.fill(0);
  waterDebt = 0;
  S.pond = 0;
  waterMap.image.data.fill(0);
  waterMap.needsUpdate = true;
}
export function weatherStep(dt = S.dt) {
  const { weather, time, wind, direction } = S;
  const follow = (a, b, k) => mix(a, b, 1 - Math.exp(-dt * k));
  const storm = weather === 4;
  S.squall = follow(S.squall, storm ? 1 : 0, storm ? 0.58 : 0.76);
  const band = 0.5 + 0.5 * Math.sin(time * 0.49 + 0.89 * Math.sin(time * 0.16));
  const squall = S.squall;
  S.cloud = follow(
    S.cloud,
    [0, 0.36, 0.83, 1, 0.95 + 0.05 * band][weather],
    1.47,
  );
  S.rain = follow(
    S.rain,
    [0, 0, 0.54 + band * 0.16, 0.82 + 0.18 * band, 0.73 + 0.27 * band][weather],
    1.35,
  );
  S.wet = follow(
    S.wet,
    S.rain > 0.01 ? Math.min(1, 0.48 + S.rain) : 0,
    S.rain > 0.01 ? 0.55 : 0.082,
  );
  S.soil = follow(S.soil, S.rain, 0.086 + (S.rain > S.soil ? 0.069 : 0));
  const target =
    wind *
    (0.965 +
      0.084 * Math.sin(time * 1.66) +
      0.066 * Math.sin(time * 0.44) +
      squall * (0.05 + 0.19 * band));
  const angle =
    direction * deg +
    squall * (Math.sin(time * 0.68) * 0.12 + Math.sin(time * 0.25) * 0.21);
  const v = S.windV;
  v.x = follow(v.x, -Math.sin(angle) * target, 1.98);
  v.z = follow(v.z, Math.cos(angle) * target, 1.98);
  S.gust = v.length();
  // Integrate phase in time. Abrupt changes of slider values must not
  // multiply or rewind the elapsed world time. The sea retains momentum.
  const ocean = S.oceanWind;
  const speed = follow(
    ocean.length(),
    S.gust,
    S.gust > ocean.length() ? 0.31 : 0.125,
  );
  if (S.gust > 0.01) {
    const aim = Math.atan2(v.z, v.x);
    const diff = Math.atan2(
      Math.sin(aim - S.seaAngle),
      Math.cos(aim - S.seaAngle),
    );
    S.seaAngle += clamp(
      diff * (1 - Math.exp(-dt * 0.18)),
      -dt * 0.044,
      dt * 0.044,
    );
  }
  ocean.set(speed * Math.cos(S.seaAngle), 0, speed * Math.sin(S.seaAngle));
  S.waveTime += dt * (1 + 0.024 * speed);
  S.hasWeather = true;
  const onshore = Math.max(0, -v.x);
  const setup = clamp(
    onshore * 0.013 + squall * (0.45 + onshore * 0.027),
    0,
    1.8,
  );
  S.tide = follow(S.tide, setup, setup > S.tide ? 0.184 : 0.09);
  U.tide.value = S.tide;
  if (S.surge) stepSurge(dt);
  U.seaFlow.value.set(ocean.x, ocean.z);
  U.seaTime.value = S.waveTime;
  U.squall.value = squall;

  U.flow.value.set(v.x, v.z);
  U.drift.value.addScaledVector(U.flow.value, dt);
  U.tick.value = time;
  U.wet.value = S.wet;
  U.storm.value = S.cloud;
  U.rain.value = S.rain;
  if (S.rain > 0.005 || S.pond > 0) {
    waterDebt += dt;
    while (waterDebt >= 0.125) {
      runoff(0.125);
      waterDebt -= 0.125;
    }
  }
}
