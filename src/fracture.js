import { Batch, clamp } from "./core.js";

// Stable material coordinates keep cuts identical when a detached section
// hits another surface. This random stream never changes the map generator.
export function noise(x) {
  let h = Math.imul(x ^ 0x21f0aaad, 0x68e31da4);
  h = Math.imul(h ^ (h >>> 16), 0x1b56c4e9);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// Voronoi tessellation of the *original* textured surface. Cells of the
// support graph own irregular regions, not the faces of their bounding box.
// A convex polygon belongs entirely to a site iff every vertex does.
// Otherwise cut it on a competing pair's bisector, interpolating shared UVs.
export function fractureSkin(mesh, b, [nx, ny, nz], [dx, dy, dz]) {
  const sites = [],
    bins = new Map(),
    layer = nx * nz;
  for (let j = 0; j < ny; j++)
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const id = sites.length,
          key = (b.index * 4141 + id) * 3;
        sites.push({
          id,
          x: i + 0.107 + 0.786 * noise(key),
          y: j + 0.107 + 0.786 * noise(key + 1),
          z: k + 0.107 + 0.786 * noise(key + 2),
        });
      }
  function distance(v, s) {
    return (v.a - s.x) ** 2 + (v.b - s.y) ** 2 + (v.c - s.z) ** 2;
  }
  function vertex(x, y, z, u, v) {
    const a = (x + b.w * 0.5) / dx,
      h = y / dy,
      c = (z + b.d * 0.5) / dz;
    const pt = { x, y, z, u, v, a, b: h, c, site: null, d: 0 };
    const i = clamp(Math.floor(a), 0, nx - 1),
      j = clamp(Math.floor(h), 0, ny - 1),
      k = clamp(Math.floor(c), 0, nz - 1);
    let winner = sites[i + j * layer + k * nx],
      best = distance(pt, winner);
    const r = Math.sqrt(best);
    const x0 = Math.max(0, Math.floor(a - r)),
      x1 = Math.min(nx - 1, Math.floor(a + r));
    const y0 = Math.max(0, Math.floor(h - r)),
      y1 = Math.min(ny - 1, Math.floor(h + r));
    const z0 = Math.max(0, Math.floor(c - r)),
      z1 = Math.min(nz - 1, Math.floor(c + r));
    for (let yy = y0; yy <= y1; yy++)
      for (let zz = z0; zz <= z1; zz++) {
        let id = yy * layer + zz * nx + x0;
        for (let xx = x0; xx <= x1; xx++, id++) {
          const site = sites[id],
            d = distance(pt, site);
          if (d < best) {
            best = d;
            winner = site;
          }
        }
      }
    pt.site = winner;
    pt.d = best;
    return pt;
  }
  const pts = mesh.t.map((_, i) =>
    vertex(
      mesh.p[3 * i],
      mesh.p[3 * i + 1],
      mesh.p[3 * i + 2],
      mesh.u[i * 2],
      mesh.u[i * 2 + 1],
    ),
  );
  function cut(poly, source, site = poly[0].site) {
    let other = null,
      delta = 1e-8;
    for (const v of poly) {
      if (v.site === site) continue;
      const d = distance(v, site) - v.d;
      if (d > delta) {
        delta = d;
        other = v.site;
      }
    }
    if (!other) {
      let g = bins.get(site.id);
      if (!g) {
        g = new Batch();
        bins.set(site.id, g);
      }
      const n = g.t.length;
      for (const v of poly) {
        g.p.push(v.x, v.y, v.z);
        g.u.push(v.u, v.v);
        g.t.push(mesh.t[source]);
        g.c.push(
          mesh.c[source * 3],
          mesh.c[source * 3 + 1],
          mesh.c[source * 3 + 2],
        );
      }
      for (let f = 2; f < poly.length; f++) g.idx.push(n, n + f - 1, n + f);
      return;
    }
    const a = [],
      d = [];
    const gap = (v) => {
      const n = distance(v, site) - distance(v, other);
      return Math.abs(n) < 1e-9 ? 0 : n;
    };
    let p = poly[poly.length - 1],
      prev = gap(p);
    for (const q of poly) {
      const g = gap(q);
      if (g * prev < 0) {
        const t = prev / (prev - g);
        const edge = vertex(
          p.x + (q.x - p.x) * t,
          p.y + (q.y - p.y) * t,
          p.z + (q.z - p.z) * t,
          p.u + (q.u - p.u) * t,
          p.v + (q.v - p.v) * t,
        );
        a.push(edge);
        d.push(edge);
      }
      if (g <= 0) a.push(q);
      if (g >= 0) d.push(q);
      p = q;
      prev = g;
    }
    if (a.length >= 3) cut(a, source, site);
    if (d.length >= 3) cut(d, source, other);
  }
  for (let f = 0; f < mesh.idx.length; f += 3) {
    const i = mesh.idx[f];
    cut([pts[i], pts[mesh.idx[f + 1]], pts[mesh.idx[f + 2]]], i);
  }
  return bins;
}

// A slab boundary is evaluated from its two *shared* plan vertices, so
// adjacent fragments fit exactly before separation. Never insert a new solid
// across a missing bay. Curved towers project this outline into their hull.
export function slab(g, c, top, project) {
  const { nx, nz, b, dx, dz } = c.grid;
  const base = (b.index * 16381 + c.j * 113) * 23;
  function joint(i, k) {
    const id = base + (k * (nx + 1) + i) * 2;
    return [
      (i + (i && i < nx ? (noise(id) - 0.5) * 0.49 : 0)) * dx - b.w * 0.5,
      (k + (k && k < nz ? (noise(id + 1) - 0.5) * 0.49 : 0)) * dz - b.d * 0.5,
      id,
    ];
  }
  const { i, k } = c;
  const corners = [
    joint(i, k + 1),
    joint(i + 1, k + 1),
    joint(i + 1, k),
    joint(i, k),
  ];
  const loop = [];
  for (let n = 0; n < 4; n++) {
    const a = corners[n],
      b = corners[(n + 1) % 4];
    const key =
      Math.min(a[2], b[2]) +
      487 +
      (a[0] === b[0] ? 17 : 0) +
      Math.abs(a[2] - b[2]) * 11;
    const jag = noise(key) - 0.5;
    const sign = a[2] < b[2] ? 1 : -1;
    const x = (a[0] + b[0]) * 0.5,
      z = (a[1] + b[1]) * 0.5;
    loop.push(
      project(a[0], top, a[1]),
      project(
        x + (b[1] - a[1]) * jag * sign * 0.31,
        top,
        z - (b[0] - a[0]) * jag * sign * 0.31,
      ),
    );
  }
  const center = project(c.point.x, top, c.point.z);
  const below = ([x, y, z]) => [x, y - 0.22, z];
  const sole = below(center),
    under = loop.map(below);
  const deck = [0x888076, 0x78726b, 0x8c867c, 0x908679][(c.id + b.index) % 4];
  for (let n = 0; n < loop.length; n++) {
    const j = (n + 1) % loop.length;
    g.face(center, loop[n], loop[j], null, deck);
    g.face(sole, under[j], under[n], null, 0x433f3c);
    g.face(loop[n], under[n], under[j], loop[j], n % 2 ? 0x75695c : 0x9b8c76);
  }
}
