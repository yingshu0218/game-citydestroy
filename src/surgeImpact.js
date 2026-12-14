import { S, V, road, clamp, surfaceHeight } from "./core.js";
import {
  surgeCell,
  floodDepth,
  rows,
  columns,
  edge,
  cell,
  rowZ,
} from "./surge.js";
import { noise } from "./fracture.js";

// Resolve pressure on the same objects as ordinary street interactions.
// Local overload accumulates while the flow persists, then relaxes.
function overloaded(s, obj, depth, v, dt, strength) {
  const was = s.impacts.get(obj) || 0;
  if (depth === 0 && !was) return false;
  const load = depth * (0.65 + 0.043 * v * v);
  const stress = Math.max(0, was + dt * (load - 0.44));
  if (stress >= strength) {
    s.impacts.delete(obj);
    return true;
  }
  s.impacts.set(obj, stress);
  return false;
}
function speed(s, k) {
  return Math.min(9, Math.hypot(s.qx[k], s.qz[k]) / Math.max(0.06, s.h[k]));
}
function shove(s, x, z) {
  const k = surgeCell(x, z);
  if (k < 0) return V();
  return V(-Math.max(0.1, s.qx[k]), 0, -s.qz[k]).normalize();
}
function damageFront(s, b, affect) {
  if (!b.top || s.impacts.get(b) === s.round || b.removed) return;
  // Sample only the exposed edge. A wall at the back of a dry block
  // receives no force from the wave that stopped on its seaward face.
  const x = b.x + b.w * 0.5;
  let high = 0,
    z = b.z;
  for (let i = -2; i <= 2; i++) {
    const at = b.z + b.d * 0.2 * i;
    const d = floodDepth(x + 2, at);
    if (d > high) {
      high = d;
      z = at;
    }
  }
  if (high < 0.58) return;
  const p = V(x + 0.01, Math.min(1.6, high + 0.58), z);
  if (
    affect(b, p, 6.8 + high * 1.6, clamp(10 + high * 15, 11, 33), {
      silent: true,
      water: true,
    })
  ) {
    s.impacts.set(b, s.round);
    s.wetBuildings.add(b);
    s.facades = s.wetBuildings.size;
    S.playSound?.("splash", p, 0.83);
  }
}
function refreshCells(s) {
  for (let j = 0; j < rows; j++) {
    const z = rowZ(j);
    for (let i = 10; i < columns; i++) {
      const n = j * columns + i;
      if (
        s.barrier[n] &&
        surfaceHeight(road(z) + edge - (i + 0.5) * cell, z) < 0.45
      )
        s.barrier[n] = 0;
    }
  }
}
export function floodFrame(s, tipTree, bendPost, scatterCar, affect) {
  if (s.peakDepth < 0.03) return;
  // Water pushes already detached panels and cars in the direction of
  // the flux. Dense frames keep their gravity-driven motion.
  for (const a of S.actors) {
    if (
      a.dead ||
      a.parked ||
      !(a.car || a.data?.sheet) ||
      a.pos.y > s.peakDepth + 1.1
    )
      continue;
    const k = surgeCell(a.pos.x, a.pos.z);
    if (k < 0 || s.h[k] < 0.08) continue;
    const immersed = clamp(
      s.h[k] - a.pos.y + Math.min(0.85, a.size.y * 0.5),
      0,
      1,
    );
    if (!immersed) continue;
    const v = a.body.linvel();
    const flow = shove(s, a.pos.x, a.pos.z).multiplyScalar(speed(s, k));
    flow.x -= v.x;
    flow.z -= v.z;
    if (a.car) flow.y = 4.2 - clamp(v.y, -2, 2);
    a.body.applyImpulse(
      flow.multiplyScalar(
        a.body.mass() * immersed * (1 - Math.exp(-S.dt * 2.7)),
      ),
      true,
    );
  }
  s.fxDebt += S.dt;
  if (s.fxDebt < 0.09) return;
  const dt = s.fxDebt;
  s.fxDebt = 0;
  if (s.lastCheck === undefined || S.time - s.lastCheck > 0.57) {
    refreshCells(s);
    s.lastCheck = S.time;
  }
  for (const c of S.traffic) {
    if (c.disabled) continue;
    const x = S.carX(c),
      k = surgeCell(x, c.z);
    if (k < 0) continue;
    const d = s.h[k],
      v = speed(s, k);
    if (d > 0.59 && v > 1.3 && overloaded(s, c, d, v, dt, 0.5)) {
      scatterCar(c, shove(s, x, c.z), clamp(v, 2, 7), false, true);
      s.washed++;
    }
  }
  s.street ??= [...S.trees, ...S.poles].filter((o) => surgeCell(o.x, o.z) >= 0);
  for (const o of s.street) {
    if (o.dead || o.wrecked || o.consumed) continue;
    const k = surgeCell(o.x, o.z),
      depth = s.h[k];
    const tree = o.h !== undefined;
    if (tree && o.h < 3.2) continue;
    const strength =
      (tree ? 3.9 : 6.4) + 7 * noise(Math.floor(o.z * 727 + o.x * 191));
    if (overloaded(s, o, depth, speed(s, k), dt, strength)) {
      const source = V(o.x, 0, o.z).sub(shove(s, o.x, o.z));
      if (tree) tipTree(o, source, 11);
      else bendPost(o, source, 12);
      s.bent++;
    }
  }
  if (s.peakDepth < 0.55) return;
  s.frontage ??= S.houses.filter(
    (b) =>
      Math.abs(b.z) < 177 &&
      b.x < road(b.z) - 17 &&
      b.x + b.w / 2 > road(b.z) - 58,
  );
  for (const b of s.frontage) damageFront(s, b, affect);
}
