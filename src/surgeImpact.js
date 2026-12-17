import { S, V, clamp } from "./core.js";
import { surgeCell } from "./surge.js";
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
  // Detached panels follow both incoming water and the backwash.
  return V(-s.qx[k], 0, -s.qz[k]).normalize();
}
function impactWalls(s, affect) {
  // Batch adjacent wet faces into one structural solve per building.
  for (const [b, contacts] of s.loaded) {
    let front;
    for (const w of contacts) {
      if (!s.barrier[w.n]) continue;
      if (!front || w.peak > front.peak) front = w;
    }
    if (!front || !b.top || b.removed) continue;
    const { x, z, dx, dz, depth, speed } = front;
    const at = V(x - dx * 1.8, Math.min(depth * 0.64, 3.5), z - dz * 1.8);
    const current = V(dx, 0, dz).multiplyScalar(
      Math.min(7.1, speed + Math.sqrt(depth) * 1.3),
    );
    const before = b.loss || 0,
      height = b.top;
    if (affect(b, at, 6, 0, { silent: true, water: s, contacts, current })) {
      const first = !s.wetBuildings.has(b);
      if (first) s.firstHeight.set(b, height);
      s.wetBuildings.add(b);
      s.facades = s.wetBuildings.size;
      if (first || b.loss > before + 0.019) {
        s.spray.push({ at, depth, current });
        S.playSound?.(first ? "splash" : "breakwater", at, 0.73);
      }
    }
    for (const w of contacts) w.load = w.peak = 0;
  }
  s.loaded.clear();
}
export function floodFrame(s, tipTree, bendPost, scatterCar, affect) {
  if (s.peakDepth < 0.03 && !s.loaded.size) return;
  if (s.loaded.size && s.ticks >= s.nextImpact) {
    s.nextImpact = s.ticks + 9;
    impactWalls(s, affect);
  }
  // Only count actual loss of standing height after first water contact.
  s.collapsed = 0;
  for (const [b, height] of s.firstHeight)
    if (b.top < height * 0.5) s.collapsed++;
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
  const battle = S.groundBattle;
  if (battle) {
    for (const c of battle.armor) {
      if (!c.onRoad || c.wreck) continue;
      const k = surgeCell(c.pos.x, c.pos.z);
      const depth = k < 0 ? 0 : s.h[k],
        v = k < 0 ? 0 : speed(s, k);
      if (
        overloaded(s, c, Math.max(0, depth - 1.2), v, dt, c.tank ? 8.2 : 5.3)
      ) {
        battle.submerge(c);
        s.floodedVehicles++;
        const current = shove(s, c.pos.x, c.pos.z).multiplyScalar(v);
        s.spray.push({ at: c.pos.clone(), depth, current });
      }
    }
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
}
