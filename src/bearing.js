import { clamp } from "./core.js";

// The same mass units are used in the elastic graph and in Rapier. Floors
// carry most of a bay's mass, then posts and, where present, cladding.
export function attachedMass(c) {
  return c.weight - (c.shell && !c.skin ? 0.12 : 0);
}
export function partMass(p) {
  const { c } = p;
  const frame = c.weight - (c.shell ? 0.12 : 0);
  const post = frame * (c.core ? 0.42 : 0.23);
  const skin = p.skin ? (p.skinMass ?? 0.12) : 0;
  if (p.mode === "post") return post;
  if (p.mode === "deck") return frame - post;
  return (p.frame ? frame : 0) + skin;
}

export function triangleArea(g) {
  let total = 0;
  const { p, idx } = g;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3,
      b = idx[i + 1] * 3,
      c = idx[i + 2] * 3;
    const u = p[b] - p[a],
      v = p[b + 1] - p[a + 1],
      w = p[b + 2] - p[a + 2];
    const x = p[c] - p[a],
      y = p[c + 1] - p[a + 1],
      z = p[c + 2] - p[a + 2];
    total += Math.hypot(v * z - w * y, w * x - u * z, u * y - v * x);
  }
  return total * 0.5;
}

// Integrate gravity above each bearing interface. Correct the first moments
// of the scalar spring solution with two compatible rotations of the deck.
// These sections only measure reactions. Joints still fail independently.
export function balanceMoments(st, nodes, links) {
  const rows = Array.from({ length: st.ny }, () => ({
    m: 0,
    x: 0,
    z: 0,
    y: 0,
    I: 0,
    bearings: [],
  }));
  for (const c of nodes) {
    const r = rows[c.j],
      p = c.point;
    const m = attachedMass(c) + (c.extra || 0);
    r.m += m;
    r.x += m * p.x;
    r.z += m * p.z;
    r.y += m * p.y;
    r.I += m * (p.y * p.y + 0.5 * (p.x * p.x + p.z * p.z));
    if (c.base) r.bearings.push(c);
    c.strain = c.fractured ? 0.74 : 0;
  }
  for (const e of links) if (e.vertical) rows[e.b.j].bearings.push(e);
  let mass = 0,
    mx = 0,
    mz = 0,
    my = 0,
    inertia = 0,
    mode = null;
  const pad = Math.min(st.dx, st.dz) ** 2 * 0.075;
  for (let j = st.ny - 1; j >= 0; j--) {
    const r = rows[j],
      s = r.bearings;
    mass += r.m;
    mx += r.x;
    mz += r.z;
    my += r.y;
    inertia += r.I;
    if (!s.length || !mass) continue;
    let k = 0,
      px = 0,
      pz = 0,
      rx = 0,
      rz = 0,
      sum = 0;
    for (const e of s) {
      const p = (e.b || e).point;
      const stiffness = e.a ? e.k : e.spring;
      k += stiffness;
      px += p.x * stiffness;
      pz += p.z * stiffness;
      rx += e.force * p.x;
      rz += e.force * p.z;
      sum += e.force;
    }
    px /= k;
    pz /= k;
    let xx = pad * k,
      xz = 0,
      zz = pad * k;
    for (const e of s) {
      const p = (e.b || e).point,
        a = p.x - px,
        b = p.z - pz;
      const w = e.a ? e.k : e.spring;
      xx += w * a * a;
      xz += w * a * b;
      zz += w * b * b;
    }
    const det = xx * zz - xz * xz;
    const dx = mx - rx - px * (mass - sum),
      dz = mz - rz - pz * (mass - sum);
    const ux = (dx * zz - dz * xz) / det,
      uz = (dz * xx - dx * xz) / det;
    let excess = 0,
      high = 0;
    const tx = mx / mass - px,
      tz = mz / mass - pz;
    const arm = Math.hypot(tx, tz);
    const radius = Math.sqrt((xx + zz) / k);
    const eccentricity = arm / radius;
    for (const e of s) {
      const p = (e.b || e).point;
      const reaction =
        (e.a ? e.k : e.spring) * ((p.x - px) * ux + (p.z - pz) * uz);
      // Some torque remains in the core and diagonal bracing. Tension
      // beyond the elastic range is more damaging than compression.
      const force = e.force + 0.81 * reaction;
      e.moment = force - e.force;
      e.load = Math.max(
        e.load * 0.74,
        (force < 0 ? -1.42 * force : force) / e.capacity,
      );
      if (e.load > 1) {
        excess += Math.min(3, e.load - 1);
        high = Math.max(high, e.load);
      }
    }
    if (!excess) continue;
    const y = st.dy * j;
    const height = my / mass - y;
    const radiusSq = Math.max(
      1,
      inertia / mass -
        2 * y * (my / mass) +
        y * y +
        px * px +
        pz * pz -
        (2 * (px * mx + pz * mz)) / mass,
    );
    const ratio = excess / s.length;
    const score =
      (ratio + Math.min(high - 1, 4) * 0.06) * Math.sqrt(mass / st.count);
    if (!mode || score > mode.score)
      mode = {
        x: px,
        z: pz,
        y,
        tx,
        tz,
        arm,
        radius,
        height,
        radiusSq,
        eccentricity,
        ratio,
        score,
        mass,
      };
  }
  st.hinge = mode;
}

// Drop a contact load onto neighbouring columns that actually still exist.
// The short footprint spreads compression across the contacting deck.
export function spreadLoad(st, pt, amount, loads) {
  const w = [],
    { dx, dy, dz } = st;
  let sum = 0;
  const x = pt.x - st.pos.x,
    z = pt.z - st.pos.z;
  const ix = Math.floor((x + st.b.w / 2) / dx),
    iz = Math.floor((z + st.b.d / 2) / dz);
  const iy = Math.min(st.ny - 1, Math.floor((pt.y + dy * 0.12) / dy));
  for (let k = Math.max(0, iz - 2); k <= Math.min(st.nz - 1, iz + 2); k++)
    for (let i = Math.max(0, ix - 2); i <= Math.min(st.nx - 1, ix + 2); i++)
      for (let j = iy; j >= Math.max(0, iy - 2); j--) {
        const c = st.lookup[(j * st.nz + k) * st.nx + i];
        if (!c?.frame) continue;
        const a = (x - c.point.x) / dx,
          b = (z - c.point.z) / dz,
          d = (pt.y - c.point.y) / dy - 0.5;
        const weight =
          Math.max(0, 1 - (a * a + b * b + d * d * 0.93) / 2.9) ** 2;
        if (weight) {
          w.push([c, weight]);
          sum += weight;
        }
        if (d >= -0.57) break;
      }
  for (const [c, k] of w)
    loads.set(c, (loads.get(c) || 0) + (amount * k) / sum);
}
