import { clamp } from "./core.js";
import { noise } from "./fracture.js";

// Each wounded section has a continuous displacement field. Vertices on
// opposite sides of a seam see the same field until the seam actually opens.
// Never write into packed source material. Released pieces keep their pose.
export function wound(st, failed) {
  if (!failed.length || st.bend?.depth >= 3) return;
  let x = 0,
    y = 0,
    z = 0;
  for (const { c } of failed) {
    x += c.point.x;
    y += c.point.y;
    z += c.point.z;
  }
  const n = failed.length;
  x /= n;
  y /= n;
  z /= n;
  const old = st.bend;
  if (old && Math.hypot(x - old.x, y - old.y, z - old.z) < st.dy * 1.6) return;
  const size = clamp(0.24 * Math.cbrt(n), 0.24, 1);
  st.bend = {
    x,
    y,
    z,
    tiltX: 0,
    tiltZ: 0,
    rateX: 0,
    rateZ: 0,
    sink: 0,
    speed: 0,
    amount: 0.085 * size,
    depth: (old?.depth || 0) + 1,
    prev: old,
    dy: st.dy,
    reach: Math.max(st.dx, st.dz) * (1.5 + Math.cbrt(n) * 0.55),
    limit: size,
  };
}
export function settleJoints(st, dt) {
  const q = st.hinge;
  if (
    !st.bend ||
    (q && Math.abs(st.bend.y - q.y) > st.dy * 2.7 && q.score > 0.085)
  ) {
    const focus = q || st.pending[0].b?.point || st.pending[0].point;
    wound(st, [{ c: { point: focus } }]);
  }
  const f = st.bend;
  if (!f) return;
  let strain = 0,
    weight = 0;
  for (const m of st.pending) {
    const c = m.b || m;
    const local = 1 / (1 + Math.abs(c.point.y - f.y) / f.reach);
    strain += local * clamp((m.load - 1) * 0.52 + m.fatigue * 0.74, 0, 1.4);
    weight += local;
  }
  const stress = strain / Math.max(1, weight);
  const amount = Math.min(f.limit, f.amount + dt * (0.24 + stress * 1.1));
  // Integrate the unresolved gravity moment about the current support
  // centroid. Integrate shortening separately so a centred failure drops.
  const active = q && Math.abs(q.y - f.y) < st.dy * 3;
  const yieldRatio = active ? clamp(q.ratio * 2.1, 0, 1) : 0;
  const acc = active ? (9.81 * yieldRatio) / Math.max(1, q.radiusSq) : 0;
  const damping = Math.exp(-dt * (0.44 + 3.6 * (1 - yieldRatio)));
  // Additional angular acceleration comes from differential shortening
  // on the overloaded side. Bound this term for very small footprints.
  const shortening = active
    ? (2.75 * yieldRatio) / Math.max(22, q.radius * q.radius)
    : 0;
  const rateX = clamp(
    f.rateX * damping +
      dt * (active ? acc * (q.tx + q.height * f.tiltX) + shortening * q.tx : 0),
    -0.2,
    0.2,
  );
  const rateZ = clamp(
    f.rateZ * damping +
      dt * (active ? acc * (q.tz + q.height * f.tiltZ) + shortening * q.tz : 0),
    -0.2,
    0.2,
  );
  const speed = Math.min(4.5, f.speed * damping + dt * 9.81 * yieldRatio);
  const tiltX = f.tiltX + dt * (f.rateX + rateX) * 0.5;
  const tiltZ = f.tiltZ + dt * (f.rateZ + rateZ) * 0.5;
  const len = Math.max(1, Math.hypot(tiltX, tiltZ) / 0.095);
  const sink = Math.min(0.48 * st.dy, f.sink + 0.5 * dt * (f.speed + speed));
  st.bend = {
    ...f,
    amount,
    tiltX: tiltX / len,
    tiltZ: tiltZ / len,
    rateX,
    rateZ,
    speed,
    sink,
    px: f.px ?? (active ? q.x : undefined),
    pz: f.pz ?? (active ? q.z : undefined),
  };
  st.poseChanged = true;
}

export function deform(p, j, bend, tx = 0, ty = 0, tz = 0) {
  const x = p[j] - tx,
    y = p[j + 1] - ty,
    z = p[j + 2] - tz;
  if (y <= 0.05) return;
  let drop = 0,
    leanX = 0,
    leanZ = 0;
  for (let f = bend; f; f = f.prev) {
    const h = y - f.y;
    if (h <= -f.dy * 1.55) continue;
    const dx = x - f.x,
      dz = z - f.z;
    const k = clamp(0.52 + h / (3 * f.dy), 0, 1);
    const hinge = k * k * (3 - 2 * k);
    const local = 1 / (1 + (dx * dx + dz * dz) / (f.reach * f.reach));
    const weight = hinge * f.amount;
    const slip = weight * (0.11 + 0.89 * local);
    const tx = f.tiltX,
      tz = f.tiltZ,
      upper = Math.max(0, h);
    const dip = (x - (f.px || 0)) * tx + (z - (f.pz || 0)) * tz;
    const curve = 0.5 * (tx * tx + tz * tz);
    drop +=
      slip * f.dy * (0.12 + 0.27 * local) +
      hinge * (f.sink + dip + curve * upper);
    leanX += hinge * tx * (upper - 0.5 * dip);
    leanZ += hinge * tz * (upper - 0.5 * dip);
  }
  p[j] += leanX;
  p[j + 2] += leanZ;
  p[j + 1] -= clamp(drop, 0, Math.max(0, 0.48 * y));
}
export function displaced(point, bend) {
  if (bend) {
    const p = point.toArray();
    deform(p, 0, bend);
    point.fromArray(p);
  }
  return point;
}

// Stop the cladding at the cut. Only close original open edges that face
// missing material. Shared interior triangle edges cancel in pairs.
function rims(c, skin, holes) {
  const { p, idx } = skin,
    edges = new Map(),
    keys = [];
  const point = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  const key = (i) =>
    (keys[i] ??= point(i)
      .map((x) => Math.round(x * 500))
      .join("/"));
  for (let i = 0; i < idx.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = idx[i + j],
        b = idx[i + ((j + 1) % 3)],
        ka = key(a),
        kb = key(b);
      const id = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      if (!edges.delete(id)) edges.set(id, [a, b]);
    }
  const out = [],
    { b } = c.grid;
  const inset = ([x, y, z]) => {
    const f = 0.17 + noise(Math.round(x * 111 + z * 717 + y * 1553)) * 0.22;
    const mag = Math.max(0.1, Math.hypot(x, z));
    return y >= b.h - 0.2
      ? [x, y - f, z]
      : [x - (f * x) / mag, y - 0.06, z - (f * z) / mag];
  };
  for (const [ia, ib] of edges.values()) {
    const a = point(ia),
      e = point(ib);
    if (Math.hypot(a[0] - e[0], a[1] - e[1], a[2] - e[2]) < 0.24) continue;
    const u = (a[0] + e[0]) * 0.5 - c.point.x,
      v = (a[1] + e[1]) * 0.5 - c.point.y,
      w = (a[2] + e[2]) * 0.5 - c.point.z;
    if (!holes.some((d) => d.x * u + d.y * v + d.z * w > d.lengthSq() * 0.14))
      continue;
    out.push([
      a,
      e,
      inset(e),
      inset(a),
      [0x978777, 0x645a50, 0x817366, 0x534a42][(ia + ib) % 4],
    ]);
  }
  return out;
}

export function scars(g, c, skin) {
  const holes = [],
    severed = [];
  let mask = 0;
  for (let i = 0; i < c.links.length; i++) {
    const e = c.links[i],
      n = e.a === c ? e.b : e.a;
    if (!n.frame || e.broken || (n.shell && !n.skin)) {
      const d = n.point.clone().sub(c.point);
      holes.push(d);
      if (!n.frame || e.broken) severed.push(d);
      mask |= 1 << i;
    }
  }
  if (!holes.length) return;
  if (skin) {
    if (mask !== c.mask) {
      c.rims = rims(c, skin, holes);
      c.mask = mask;
    }
    for (const rim of c.rims) g.face(...rim);
  }
  // Bent ends terminate at an exposed slab. They belong to the remaining
  // floor and disappear with it. Nothing is spawned at the impact point.
  const { dx, dy, dz, b } = c.grid;
  if (b.landmark || b.villa || !severed.length) return;
  for (const d of severed) {
    if (d.y !== 0) continue;
    const id = c.id * 93 + b.index * 13 + (d.x ? 11 : 0);
    const u = Math.sign(d.x),
      v = Math.sign(d.z);
    const [x, y, z] = c.cap || [
      c.point.x,
      c.point.y + dy * 0.5 - 0.035,
      c.point.z,
    ];
    if (!c.cap && b.tower) continue;
    for (let i = 0; i < 2; i++) {
      const side = (noise(id + i) - 0.5) * 1.3;
      const length = (u ? dx : dz) * 0.5;
      const a = [
        x + u * length * 0.45 + v * side,
        y - 0.14,
        z + v * length * 0.45 + u * side,
      ];
      const m = [
        x + u * length + v * side,
        y - 0.15,
        z + v * length + u * side,
      ];
      const l = 0.42 + noise(id + 7 * i + 2) * 1.31;
      const end = [
        m[0] + u * l + v * 0.23,
        y - 0.18 - noise(id + i + 5) * 1.09,
        m[2] + v * l - u * 0.21,
      ];
      g.line(a, m, 0.066, 0x413731);
      g.line(m, end, 0.066, 0x4c3b31);
    }
  }
}
