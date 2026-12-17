import { attachedMass, triangleArea, balanceMoments } from "./bearing.js";
import { wound, settleJoints, scars, deform, displaced } from "./distress.js";
import { Batch, V, clamp } from "./core.js";
import { geometryFor } from "./city.js";

import { fractureSkin, noise, slab } from "./fracture.js";
// Only the architectural outline determines where frame members exist.
// Canopies and spires are not themselves full-height frame extensions.
function envelope(mesh, dims, step, b) {
  const low = [-b.w / 2, 0, -b.d / 2],
    shell = new Set();
  const pts = mesh.t.map((t, i) => {
    const x = mesh.p[i * 3],
      y = mesh.p[i * 3 + 1],
      z = mesh.p[i * 3 + 2];
    return [x, y, z, x, y + 0.043 * x - 0.034 * z, z];
  });
  const strides = [1, dims[0] * dims[2], dims[0]];

  function split(poly, axis, id) {
    for (; axis < 3; axis++) {
      let lo = Infinity,
        hi = -Infinity;
      for (const p of poly) {
        lo = Math.min(lo, p[3 + axis]);
        hi = Math.max(hi, p[3 + axis]);
      }
      const span = step[axis],
        min = low[axis],
        max = dims[axis] - 1;
      const i = clamp(Math.floor((lo - min + 1e-6) / span), 0, max);
      const j = clamp(Math.floor((hi - min - 1e-6) / span), 0, max);
      if (i >= j) {
        id += strides[axis] * i;
        continue;
      }
      const boundary = min + Math.ceil((i + j) / 2) * span;
      const left = [],
        right = [];
      let a = poly[poly.length - 1],
        da = a[3 + axis] - boundary;
      for (const p of poly) {
        const d = p[3 + axis] - boundary;
        if (d * da < 0) {
          const k = da / (da - d),
            v = a.map((val, l) => val + (p[l] - val) * k);
          v[3 + axis] = boundary;
          left.push(v);
          right.push(v);
        }
        if (d <= 0) left.push(p);
        if (d >= 0) right.push(p);
        a = p;
        da = d;
      }
      if (left.length > 2) split(left, axis, id);
      if (right.length > 2) split(right, axis, id);
      return;
    }
    shell.add(id);
  }
  for (let i = 0; i < mesh.idx.length; i += 3)
    split([pts[mesh.idx[i]], pts[mesh.idx[i + 1]], pts[mesh.idx[i + 2]]], 0, 0);
  return shell;
}

// A bowed column keeps its original two half-lengths when its lower end
// folds towards the slab. The knee direction is stable in material space.
function pillar(g, c, part, foot, cap, width, color) {
  const stress = part.strain ?? c.strain;
  const crush = part.crush || 0;
  if (!crush && stress < 0.24) {
    if (c.grid.b.tower) g.line(foot, cap, width, color);
    else
      g.box(
        foot[0],
        (foot[1] + cap[1]) * 0.5,
        foot[2],
        width,
        cap[1] - foot[1],
        width,
        color,
      );
    return;
  }
  const theta = noise(117 * c.id + 421 * c.grid.b.index) * Math.PI * 2;
  const u = Math.cos(theta),
    v = Math.sin(theta);
  const a = V(...foot),
    b = V(...cap),
    L = a.distanceTo(b);
  a.lerp(b, crush);
  const d = crush
    ? Math.sqrt(Math.max(0, L * L - a.distanceToSquared(b))) * 0.5
    : L * 0.12 * (stress - 0.24) ** 1.6;
  const mid = a
    .clone()
    .lerp(b, 0.5)
    .add(V(u * d, 0, v * d));
  const scar = crush || stress > 0.71;
  const gap = scar ? Math.min(0.11, width * 0.3) : 0;
  g.line(a.toArray(), mid.clone().lerp(a, gap).toArray(), width, color);
  g.line(
    mid.clone().lerp(b, gap).toArray(),
    b.toArray(),
    width,
    scar ? 0x564f45 : color,
  );
  if (scar && !c.grid.b.villa) {
    // Rebar bridges the split at the knee, never detached from the member.
    for (const k of [-0.26, 0.26]) {
      const across = V(v * width * k, 0, -u * width * k);
      const l = mid.clone().lerp(a, 0.15).add(across);
      const r = mid.clone().lerp(b, 0.15).add(across);
      const j = mid
        .clone()
        .add(across)
        .add(V(u * width * 0.35, 0, v * width * 0.35));
      g.line(l.toArray(), j.toArray(), 0.055, 0x44332b);
      g.line(j.toArray(), r.toArray(), 0.055, 0x533e2e);
    }
  }
}

// Project the deck corners onto the same curved, tapered outline as sail().
// This keeps floor plates and column ends inside the glass even at the crown.
function towerFrame(g, c, mode, part) {
  const { dx, dy, dz, b } = c.grid;
  const { x, y, z } = c.point;
  const top = y + dy * 0.5 - 0.08;
  function fit(x, y, z) {
    let h = Math.min(y / b.h, 1);
    for (let i = 0; i < 3; i++) {
      const v = clamp(
        ((x * 2) / b.w + 0.18 * h * h) / (1 - 0.23 * h ** 3),
        -1,
        1,
      );
      h = clamp(y / b.h + 0.102 * h ** 8 * (1 + v), 0, 1);
    }
    const l = -0.09 * b.w * h * h,
      a = 0.49 * b.w * (1 - 0.23 * h ** 3),
      d = 0.49 * b.d * (1 - 0.46 * h * h);
    const scale = Math.max(1, Math.hypot((x - l) / a, z / d));
    const u = l + (x - l) / scale;
    return [
      u,
      Math.min(
        y,
        b.h *
          (1 - 0.102 * (1 + clamp((u + 0.09 * b.w) / (0.385 * b.w), -1, 1))) -
          0.28,
      ),
      z / scale,
    ];
  }
  const cap = fit(x, top, z),
    foot = fit(x, top - dy, z);
  c.cap = cap;
  if (mode !== "post") slab(g, c, top, fit);
  if (cap[1] - foot[1] > 0.6) {
    if (mode !== "deck")
      pillar(
        g,
        c,
        part,
        foot,
        cap,
        c.core ? 0.81 : 0.39,
        c.core ? 0x534e49 : 0x685f54,
      );
    const a = fit(x - dx / 2, top - 0.31, z),
      d = fit(x + dx / 2, top - 0.31, z);
    if (mode !== "post" && Math.hypot(d[0] - a[0], d[2] - a[2]) > 0.25)
      g.line(a, d, 0.42, 0x544d46);
    if (mode !== "deck" && c.core)
      g.box(
        x,
        y + dy * 0.5 * (part.crush || 0),
        z,
        dx * 0.61,
        dy * (1 - (part.crush || 0)),
        0.31,
        0x716b64,
      );
  }
}

// Cut a released window or roof patch along an oblique line. Interpolate
// texture coordinates at the cut. Every triangle belongs to one side only.
export function cleave(part) {
  const { skin: raw, c } = part;
  const cut = [new Batch(), new Batch()];
  const k =
    0.74 *
    Math.sin(c.id * 15.3 + c.grid.b.index * 2.39 + (part.cut || 0) * 4.97 + 1);
  const axis = [0.55 + k * 0.57, 0.76, -0.8 + k];
  const pts = Array.from(raw.t, (t, i) => {
    const x = raw.p[i * 3],
      y = raw.p[i * 3 + 1],
      z = raw.p[i * 3 + 2];
    return [
      x,
      y,
      z,
      raw.u[i * 2],
      raw.u[i * 2 + 1],
      x * axis[0] + y * axis[1] + z * axis[2],
    ];
  });
  let lo = Infinity,
    hi = -Infinity;
  for (const p of pts) {
    lo = Math.min(lo, p[5]);
    hi = Math.max(hi, p[5]);
  }
  if (hi - lo < 1.6) return [part];
  const plane = (lo + hi) * 0.5 + (hi - lo) * k * 0.19;
  for (let i = 0; i < raw.idx.length; i += 3) {
    const idx = raw.idx[i],
      tri = [pts[idx], pts[raw.idx[i + 1]], pts[raw.idx[i + 2]]],
      polys = [[], []];
    let a = tri[2];
    for (const p of tri) {
      const d = p[5] - plane,
        prev = a[5] - plane;
      if (d * prev < 0) {
        const t = prev / (prev - d),
          crossing = a.map((v, j) => v + (p[j] - v) * t);
        polys[0].push(crossing);
        polys[1].push(crossing);
      }
      if (d <= 0) polys[0].push(p);
      if (d >= 0) polys[1].push(p);
      a = p;
    }
    for (let j = 0; j < 2; j++) {
      const poly = polys[j],
        g = cut[j];
      if (poly.length < 3) continue;
      const v = g.t.length;
      for (const p of poly) {
        g.p.push(p[0], p[1], p[2]);
        g.u.push(p[3], p[4]);
        g.c.push(raw.c[idx * 3], raw.c[idx * 3 + 1], raw.c[idx * 3 + 2]);
        g.t.push(raw.t[idx]);
      }
      for (let f = 2; f < poly.length; f++) g.idx.push(v, v + f - 1, v + f);
    }
  }
  if (cut.some((g) => !g.idx.length)) return [part];
  const areas = cut.map(triangleArea),
    total = areas[0] + areas[1];
  if (Math.min(...areas) < 1e-5) return [part];
  return cut.map((skin, i) => ({
    skinMass: ((part.skinMass ?? 0.12) * areas[i]) / total,
    skin,
    c,
    frame: false,
    cut: (part.cut || 0) + 1,
    bend: part.bend,
    rim: part.rim,
  }));
}

function append(g, raw, tone = 1) {
  const first = g.t.length;
  for (let i = 0; i < raw.t.length; i++) {
    const j = i * 3;
    g.p.push(raw.p[j] + g.tx, raw.p[j + 1] + g.ty, raw.p[j + 2] + g.tz);
    g.c.push(raw.c[j] * tone, raw.c[j + 1] * tone, raw.c[j + 2] * tone);
    g.u.push(raw.u[2 * i], raw.u[2 * i + 1]);
    g.t.push(raw.t[i]);
  }
  for (const i of raw.idx) g.idx.push(i + first);
}

// The source cladding is already packed. Copy it once into the final
// buffers with its mesh offsets instead of appending individual UV values
// to expanding JS arrays during every partial collapse.
function packSurface(g) {
  let start = g.t.length,
    index = g.idx.length,
    total = start,
    count = index;
  for (const entry of g.surface) {
    total += entry.skin.t.length;
    count += entry.skin.idx.length;
  }
  for (const [name, n] of [
    ["p", 3],
    ["c", 3],
    ["u", 2],
    ["t", 1],
    ["idx", 0],
  ]) {
    const array = n ? new Float32Array(total * n) : new Uint32Array(count);
    array.set(g[name]);
    g[name] = array;
  }
  for (const entry of g.surface) {
    const { skin, wear } = entry,
      shade = 1 - 0.59 * wear;
    entry.start = start;
    g.t.set(skin.t, start);
    g.u.set(skin.u, start * 2);
    let at = start * 3;
    for (let i = 0; i < skin.p.length; i += 3, at += 3) {
      g.p[at] = skin.p[i] + g.tx;
      g.p[at + 1] = skin.p[i + 1] + g.ty;
      g.p[at + 2] = skin.p[i + 2] + g.tz;
      g.c[at] = skin.c[i] * shade;
      g.c[at + 1] = skin.c[i + 1] * shade;
      g.c[at + 2] = skin.c[i + 2] * shade;
    }
    for (let j = 0; j < skin.idx.length; j++)
      g.idx[index++] = start + skin.idx[j];
    start += skin.t.length;
    if (wear > 0) g.fractures.push([entry.start, start, wear]);
  }
}

// Interior members are part of the building from the start. Only render
// them when exposed to air or travelling with their original material.
export function drawPart(g, part, showFrame = true) {
  const first = g.t.length;
  rawPart(g, part, showFrame);
  if (showFrame && part.attached) scars(g, part.c, part.skin);
  const bend = part.bend === undefined ? part.c.grid.bend : part.bend;
  if (bend)
    for (let i = first * 3; i < g.p.length; i += 3)
      deform(g.p, i, bend, g.tx, g.ty, g.tz);
}
function rawPart(g, part, showFrame) {
  const { c, skin, frame, mode } = part;
  if (skin) {
    const from = g.t.length;
    const wear = Math.max(
      1 - c.finish,
      Math.min(0.86, (part.strain ?? c.strain) * 0.8),
      part.rim || (part.attached && showFrame) ? 0.49 : 0,
    );
    if (g.surface) g.surface.push({ skin, c, wear });
    else append(g, skin, 1 - 0.59 * wear);
    if (part.crush) {
      // Crimp the still-attached curtain wall toward its supporting sill.
      const top = c.point.y + c.grid.dy * 0.5,
        dx = c.point.x,
        dz = c.point.z;
      const scale = 1 / Math.max(1, Math.hypot(dx, dz));
      for (let i = from * 3; i < g.p.length; i += 3) {
        const h = Math.max(0, top - g.p[i + 1] + g.ty);
        const kink =
          Math.sin(3.14 * clamp(h / c.grid.dy, 0, 1)) * part.crush * 0.52;
        g.p[i] += kink * dx * scale;
        g.p[i + 2] += kink * dz * scale;
        g.p[i + 1] += h * part.crush;
      }
    }
    if (!g.surface && wear > 0) g.fractures.push([from, g.t.length, wear]);
  }
  if ((!frame && mode !== "post") || !showFrame) return;
  if (c.grid.b.tower) return towerFrame(g, c, mode, part);
  const landmark = c.grid.b;
  if (
    landmark.landmark &&
    c.point.y > landmark.roofline(landmark, c.point.x, c.point.z)
  )
    return;
  const { x, y, z } = c.point,
    { dx, dy, dz } = c.grid;
  const width = c.core ? 0.79 : 0.37;
  const top = y + dy * 0.5 - 0.035;
  if (mode !== "post") {
    slab(g, c, top, (u, v, w) => [u, v, w]);
    g.box(x, top - 0.36, z, dx, 0.32, width * 0.86, 0x554d44);
  }
  if (mode !== "deck") {
    pillar(
      g,
      c,
      part,
      [x, y - dy * 0.5, z],
      [x, top - 0.105, z],
      width,
      c.core ? 0x4c4946 : 0x74685c,
    );
    const fold = part.crush || 0;
    if (c.core)
      g.box(
        x,
        y + dy * 0.5 * fold,
        z,
        dx * 0.62,
        dy * (1 - fold),
        0.31,
        0x5b5751,
      );
  }
}

// Pick a fracture origin at the actual contact and propagate neighbouring
// pieces through connected material. Cracks favour weaker seams. This avoids
// cutting the same horizontal slice on every collision.
export function groups(
  parts,
  maxSize = Infinity,
  linked = false,
  contact = null,
) {
  const waiting = new Map(parts.map((p) => [p.c, p])),
    result = [];
  for (const start of parts) {
    if (!waiting.delete(start.c)) continue;
    const items = [start];
    for (let i = 0; i < items.length; i++) {
      const c = items[i].c;
      for (const edge of c.links) {
        if (linked && edge.broken) continue;
        const n = edge.a === c ? edge.b : edge.a;
        if (!waiting.has(n)) continue;
        items.push(waiting.get(n));
        waiting.delete(n);
      }
    }
    if (items.length <= maxSize) {
      result.push(items);
      continue;
    }
    if (maxSize <= 1) {
      for (const p of items) result.push([p]);
      continue;
    }
    const nodes = items.map((p) => ({
      p,
      c: p.c,
      d: Infinity,
      min: Infinity,
      owner: -1,
    }));
    const index = new Map(nodes.map((n) => [n.c, n]));
    let root = nodes[0];
    if (contact)
      for (const n of nodes) {
        if (
          n.c.point.distanceToSquared(contact) <
          root.c.point.distanceToSquared(contact)
        )
          root = n;
      }
    const count = Math.ceil(items.length / maxSize),
      queue = [],
      portions = [];
    for (let i = 0; i < count; i++) {
      root.owner = i;
      root.d = 0;
      queue.push(root);
      portions.push([]);
      let best = -1,
        next;
      for (const n of nodes) {
        n.min = Math.min(n.min, n.c.point.distanceToSquared(root.c.point));
        const score = n.min * (0.65 + noise(n.c.id * 89 + root.c.id));
        if (score > best) {
          best = score;
          next = n;
        }
      }
      root = next;
    }
    for (let i = 0; i < queue.length; i++) {
      const here = queue[i];
      for (const e of here.c.links) {
        const n = index.get(e.a === here.c ? e.b : e.a);
        if (!n || (linked && e.broken)) continue;
        const cost =
          (0.5 + noise(e.a.id * 67 + e.b.id)) *
          (e.vertical ? 1.13 : 1) *
          (1 + Math.min(3, e.fatigue + e.load * 0.29));
        if (here.d + cost >= n.d) continue;
        n.d = here.d + cost;
        n.owner = here.owner;
        queue.push(n);
      }
    }
    for (const n of nodes) portions[n.owner].push(n.p);
    result.push(...portions);
  }
  return result;
}

// Merge only contiguous occupied bays into collision shapes. Holes stay open.
export function boxes(grid, cells, maxRows = Infinity) {
  const { nx, nz, ny, dx, dy, dz, b } = grid;
  const occupied = new Set(cells.map((c) => c.id)),
    result = [],
    stride = nx * nz;
  function filled(start, sx, sz) {
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++)
        if (!occupied.has(start + x + z * nx)) return false;
    return true;
  }
  for (const c of cells) {
    const { id, i, j, k } = c;
    if (!occupied.has(id)) continue;
    let sx = 1,
      sz = 1,
      sy = 1;
    while (i + sx < nx && occupied.has(id + sx)) sx++;
    while (k + sz < nz && filled(id + sz * nx, sx, 1)) sz++;
    while (sy < maxRows && j + sy < ny && filled(id + sy * stride, sx, sz))
      sy++;
    for (let y = 0; y < sy; y++)
      for (let z = 0; z < sz; z++)
        for (let x = 0; x < sx; x++)
          occupied.delete(id + x + z * nx + y * stride);
    result.push({
      center: V(
        (i + sx / 2) * dx - b.w / 2,
        (j + sy / 2) * dy,
        (k + sz / 2) * dz - b.d / 2,
      ),
      size: V(sx * dx, sy * dy, sz * dz),
    });
  }
  return result;
}

function packSkin(cells) {
  const attrs = {
    p: Float32Array,
    c: Float32Array,
    u: Float32Array,
    t: Float32Array,
    idx: Uint32Array,
  };
  for (const [name, ArrayType] of Object.entries(attrs)) {
    const count = cells.reduce(
      (sum, c) => sum + (c.skin?.[name].length || 0),
      0,
    );
    const store = new ArrayType(count);
    let offset = 0;
    for (const c of cells) {
      if (!c.skin) continue;
      const src = c.skin[name];
      store.set(src, offset);
      c.skin[name] = store.subarray(offset, offset + src.length);
      offset += src.length;
    }
  }
}

export class Structure {
  constructor(b) {
    this.b = b;
    const nx = (this.nx = clamp(Math.ceil(b.w / 4.55), 4, 8)),
      nz = (this.nz = clamp(Math.ceil(b.d / 4.55), 4, 8)),
      ny = (this.ny = clamp(Math.round(b.h / 3.85), 3, 32));
    const dx = (this.dx = b.w / nx),
      dy = (this.dy = b.h / ny),
      dz = (this.dz = b.d / nz);
    const mesh = new Batch(),
      dims = [nx, ny, nz],
      step = [dx, dy, dz];
    geometryFor(mesh, b, 0, b.h);
    const skins = fractureSkin(mesh, b, dims, step);
    const opening = b.landmark || b.tower || b.shellH < b.h;
    const shell = opening
      ? (b.envelope ??= envelope(mesh, dims, step, b))
      : null;
    this.cells = [];
    this.links = [];
    this.lookup = [];
    this.count = 0;
    this.loss = 0;
    for (let j = 0; j < ny; j++)
      for (let k = 0; k < nz; k++)
        for (let i = 0; i < nx; i++) {
          const id = (j * nz + k) * nx + i,
            skin = skins.get(id),
            inWall = shell?.has(id);
          const point = V(
            (i + 0.5) * dx - b.w / 2,
            (j + 0.5) * dy,
            (k + 0.5) * dz - b.d / 2,
          );
          const u = (point.x * 2) / b.w,
            v = (point.z * 2) / b.d,
            h = point.y / b.h;
          if (
            b.landmark &&
            !inWall &&
            point.y > b.roofline(b, point.x, point.z)
          )
            continue;
          if (b.tower && !inWall) {
            const m = (u + 0.18 * h * h) / (1 - 0.23 * h ** 3);
            if (
              Math.hypot(m, v / (1 - 0.46 * h * h)) > 0.961 ||
              h > 1 - 0.102 * (1 + m)
            )
              continue;
          }
          if (b.shellH < b.h && !inWall && point.y > b.shellH) {
            const level = clamp(Math.floor((point.y - b.shellH) / 6.8), 0, 2);
            if (
              Math.abs(point.x + level * 1.34) >
                (b.w * (0.82 - 0.18 * level)) / 2 ||
              Math.abs(point.z + level * 0.55) >
                (b.d * (0.87 - 0.21 * level)) / 2
            )
              continue;
          }
          const core = Math.abs(u) < 0.39 && Math.abs(v) < 0.39;
          const c = {
            grid: this,
            id,
            i,
            j,
            k,
            point,
            core,
            shell: !!skin,
            skin,
            frame: true,
            links: [],
            hp: 1,
            finish: 1,
            grounded: j === 0,
            strain: 0,
            slot: this.cells.length,
            weight: core ? 1.26 : 1,
            load: 0,
            base: j === 0,
            fatigue: 0,
          };
          this.cells.push(c);
          this.lookup[id] = c;
          for (const n of [
            i && this.lookup[id - 1],
            k && this.lookup[id - nx],
            j && this.lookup[id - nx * nz],
          ]) {
            if (!n) continue;
            const vertical = j !== n.j;
            const edge = {
              a: n,
              b: c,
              vertical,
              broken: false,
              fatigue: 0,
              load: 0,
              stiffness: vertical ? (core ? 1.35 : 1) : 0.34,
            };
            n.links.push(edge);
            c.links.push(edge);
            this.links.push(edge);
          }
        }
    // A cut through an overhanging eave can fall outside the support
    // envelope. Hand it to the nearest actual member, exactly once.
    if (shell)
      for (const [id, skin] of skins) {
        if (this.lookup[id]) continue;
        const i = id % nx,
          k = Math.floor(id / nx) % nz,
          j = Math.floor(id / (nx * nz));
        let best = Infinity,
          anchor;
        for (const c of this.cells) {
          const d = (i - c.i) ** 2 + (j - c.j) ** 2 + (k - c.k) ** 2;
          if (d < best) {
            best = d;
            anchor = c;
          }
        }
        anchor.shell = true;
        if (anchor.skin) append(anchor.skin, skin);
        else anchor.skin = skin;
      }
    packSkin(this.cells);
    this.count = this.cells.length;
    this.pos = V(b.x, 0, b.z);
    this.focus = V();
    this.pending = [];
    this.heat = 0;
    this.bend = null;
    this.u = new Float64Array(this.count);
  }
  occupiedAt(x, z) {
    const { b, dx, dz, nx, nz } = this;
    const i = clamp(Math.floor((x - b.x + b.w / 2) / dx), 0, nx - 1),
      k = clamp(Math.floor((z - b.z + b.d / 2) / dz), 0, nz - 1);
    return !!this.lookup[k * nx + i]?.frame;
  }
  heightAt(x, z) {
    const { b, dx, dy, dz, nx, nz, ny } = this;
    const i = clamp(Math.floor((x - b.x + b.w / 2) / dx), 0, nx - 1),
      k = clamp(Math.floor((z - b.z + b.d / 2) / dz), 0, nz - 1);
    for (let j = ny - 1; j >= 0; j--) {
      const c = this.lookup[(j * nz + k) * nx + i];
      if (c?.frame)
        return (
          displaced(V(x - b.x, (j + 1) * dy, z - b.z), this.bend).y +
          (c.skin && b.villa && j === ny - 1
            ? b.roof *
              (1 -
                Math.max(
                  (Math.abs(x - b.x) * 2) / b.w,
                  (Math.abs(z - b.z) * 2) / b.d,
                ))
            : 0)
        );
    }
    return 0;
  }
  // An overloaded but still connected building keeps the same topology.
  // Cache its rest positions while it bends. Reuse the GPU buffers until
  // a material transfer actually changes the set of exposed faces.
  poseOnly() {
    const geo = this.b.block?.mesh?.geometry;
    if (
      !geo ||
      this.cachedBlock !== this.b.block ||
      !this.restPose ||
      geo.attributes.position.array.length !== this.restPose.length
    )
      return false;
    const attr = geo.attributes.position;
    this.applyPose(attr.array);
    attr.needsUpdate = true;
    geo.boundingSphere = geo.boundingBox = null;
    const fracture = geo.attributes.fracture;
    for (const entry of this.skinRanges || []) {
      const stress = Math.min(0.91, entry.c.strain * 0.8);
      if (stress <= entry.wear + 0.01) continue;
      entry.wear = stress;
      fracture.array.fill(
        stress,
        entry.start,
        entry.start + entry.skin.t.length,
      );
      fracture.needsUpdate = true;
    }
    if (!this.pending.length) {
      this.skinRanges = null;
      this.restPose = null;
    }
    return true;
  }
  applyPose(array) {
    const pos = this.pos;
    array.set(this.restPose);
    if (this.bend)
      for (let i = 0; i < array.length; i += 3)
        deform(array, i, this.bend, pos.x, 0, pos.z);
  }
  draw(g, solo = false) {
    const cache = solo && this.pending.length > 0;
    if (solo) g.surface = [];
    for (const c of this.cells) {
      if (!c.frame) continue;
      let show = c.shell && !c.skin;
      for (const edge of c.links) {
        const n = edge.a === c ? edge.b : edge.a;
        if (!n.frame || (n.shell && !n.skin)) {
          show = true;
          break;
        }
      }
      drawPart(
        g,
        {
          c,
          skin: c.skin,
          frame: c.frame,
          attached: true,
          bend: solo ? null : this.bend,
        },
        show,
      );
    }
    this.restPose = null;
    this.skinRanges = null;
    if (solo) packSurface(g);
    if (cache) {
      this.skinRanges = g.surface;
      this.cachedBlock = this.b.block;
      this.restPose = g.p.slice();
    }
    if (solo && this.bend)
      for (let i = 0; i < g.p.length; i += 3)
        deform(g.p, i, this.bend, this.pos.x, 0, this.pos.z);
  }
  take(c, frame) {
    const rim = c.skin && c.rims?.length > 0;
    const piece = {
      c,
      skin: c.skin,
      frame,
      bend: this.bend,
      rim,
      strain: c.strain,
    };
    const fraction = c.shell ? 0.13 : 0;
    this.loss += (frame ? 1 - fraction : 0) + (c.skin ? fraction : 0);
    c.skin = null;
    if (frame) c.frame = false;
    return piece;
  }
  hit(p, r, power, opt = {}) {
    const local = p.clone().sub(this.pos);
    const cladding = [],
      failed = [];
    let touched = false;
    for (const c of this.cells) {
      if (!c.frame) continue;
      const delta = c.point.clone().sub(local);
      const dx = Math.abs(delta.x),
        dy = Math.abs(delta.y),
        dz = Math.abs(delta.z);
      const d = Math.hypot(
        Math.max(0, dx - this.dx * 0.24),
        Math.max(0, dy - this.dy * 0.23) * (opt.column ? 0.16 : 1),
        Math.max(0, dz - this.dz * 0.24),
      );
      if (d >= r) continue;
      const texture = 1 + 0.09 * Math.sin(c.id * 18.82 + this.b.index * 2.381);
      const force =
        power * (1 - d / r) ** 1.39 * texture * (opt.silent ? 0.37 : 1);
      if (force < 0.6) continue;
      touched = true;
      const resistance = c.core ? 24 : this.b.villa ? 10.3 : 13;
      c.hp = clamp(c.hp - force / resistance, 0, 1);
      if (c.skin)
        c.finish = clamp(
          c.finish - force / (this.b.tile === 0 ? 3.05 : 4.9),
          0,
          1,
        );
      if (!c.hp) failed.push(this.take(c, true));
      else if (c.skin && !c.finish) cladding.push(this.take(c, false));
    }
    return this.resolveDamage(p, touched, cladding, failed);
  }
  // Water loads the bays bordering a wet grid face. Sheet loss,
  // ground scour and member damage accumulate at different rates.
  // Unsupported sections are still released by the normal gravity solver.
  inundate(p, contacts) {
    const cladding = [],
      failed = [];
    let touched = false;
    const { b, nx, nz, dx, dz, dy } = this;
    for (const wall of contacts) {
      const i = clamp(Math.floor((wall.x - b.x + b.w * 0.5) / dx), 0, nx - 1);
      const k = clamp(Math.floor((wall.z - b.z + b.d * 0.5) / dz), 0, nz - 1);
      for (let j = 0; j < this.ny && j * dy < wall.depth; j++) {
        const c = this.lookup[(j * nz + k) * nx + i];
        if (!c?.frame) continue;
        const wet = 1 - (j * dy) / wall.depth;
        const resistance =
          (c.core ? 2.15 : 1) * (b.villa ? 4.25 : b.landmark ? 15 : 10.4);
        const strain =
          (wall.load * wet * wet * (0.9 + 0.21 * noise(b.index * 177 + c.id))) /
          resistance;
        if (c.skin)
          c.finish = clamp(c.finish - strain * (b.villa ? 6.6 : 10.5), 0, 1);
        if (c.base) {
          const soil = c.soil ?? 1;
          c.soil = Math.max(
            Math.min(0.09, soil),
            soil - strain * (0.21 + 0.061 * wall.speed),
          );
        }
        c.hp = clamp(c.hp - strain, 0, 1);
        touched = true;
        if (!c.hp) failed.push(this.take(c, true));
        else if (c.skin && !c.finish) cladding.push(this.take(c, false));
      }
    }
    return this.resolveDamage(p, touched, cladding, failed);
  }
  resolveDamage(p, touched, cladding, failed) {
    if (failed.length) wound(this, failed);
    if (touched) this.focus.copy(p);
    const free = touched ? this.balance() : [];
    this.update();
    return { touched, cladding, failed, free };
  }
  update() {
    let top = 0,
      wear = 0;
    for (const c of this.cells)
      if (c.frame) {
        top = Math.max(top, c.j + 1);
        wear += 0.21 * (1 - c.hp) + (c.skin ? 0.08 * (1 - c.finish) : 0);
      }
    this.b.top = top === this.ny ? this.b.h : top * this.dy;
    this.b.loss = clamp((this.loss + wear) / this.count, 0, 1);
  }
  // Connectivity to ground is checked separately from carrying capacity.
  balance() {
    const connected = [],
      free = [];
    for (const c of this.cells) {
      c.grounded = !!(c.frame && c.base);
      if (c.grounded) connected.push(c);
    }
    for (let i = 0; i < connected.length; i++) {
      const c = connected[i];
      for (const e of c.links) {
        const n = e.a === c ? e.b : e.a;
        if (!e.broken && n.frame && !n.grounded) {
          n.grounded = true;
          connected.push(n);
        }
      }
    }
    for (const c of this.cells)
      if (c.frame && !c.grounded) free.push(this.take(c, true));
    this.pending = [];
    this.hinge = null;
    if (connected.length) this.solve(connected);
    if (!this.pending.length && this.bend)
      this.bend = { ...this.bend, speed: 0, rateX: 0, rateZ: 0 };
    return free;
  }
  // Sparse elastic network: solve K u = weight by conjugate gradients,
  // then compare each joint's load to its remaining game strength.
  solve(nodes) {
    const n = this.count,
      u = this.u;
    const links = this.links.filter((e) => !e.broken && e.a.frame && e.b.frame);
    const base = nodes.filter((c) => c.base);
    const residual = new Float64Array(n),
      direction = new Float64Array(n),
      product = new Float64Array(n);
    const strength = (c) => 0.12 + 0.88 * c.hp;
    for (const c of base)
      c.spring =
        (c.core ? 1.35 : 1) *
        strength(c) *
        (c.soil ?? 1) *
        (1 - 0.52 * c.fatigue ** 2);
    for (const e of links) {
      e.k =
        e.stiffness *
        strength(e.a) *
        strength(e.b) *
        (1 - 0.57 * e.fatigue ** 2);
      e.i = e.a.slot;
      e.j = e.b.slot;
    }
    function apply(v) {
      product.fill(0);
      for (const c of base) product[c.slot] = v[c.slot] * c.spring;
      for (let t = 0; t < links.length; t++) {
        const e = links[t],
          a = e.i,
          b = e.j;
        const f = e.k * (v[a] - v[b]);
        product[a] += f;
        product[b] -= f;
      }
    }
    apply(u);
    let r2 = 0;
    for (const c of nodes) {
      const i = c.slot;
      direction[i] = residual[i] =
        attachedMass(c) + (c.extra || 0) - product[i];
      r2 += residual[i] ** 2;
    }
    for (
      let iter = 0;
      iter < Math.min(n, 3 * this.ny + 32) && r2 > n * 0.000021;
      iter++
    ) {
      apply(direction);
      let den = 0;
      for (let i = 0; i < n; i++) den += direction[i] * product[i];
      const alpha = r2 / Math.max(den, 1e-18);
      let next = 0;
      for (let i = 0; i < n; i++) {
        u[i] += alpha * direction[i];
        residual[i] -= alpha * product[i];
        next += residual[i] ** 2;
      }
      for (let i = 0; i < n; i++)
        direction[i] = residual[i] + (next / r2) * direction[i];
      r2 = next;
    }
    const add = (member, f, capacity) => {
      member.force = f;
      member.capacity = capacity * (1 - 0.36 * member.fatigue ** 2);
      member.load = Math.abs(f) / member.capacity;
    };
    for (const c of base)
      add(
        c,
        c.spring * u[c.slot],
        (this.ny + 0.4) * (c.core ? 2.42 : 1.75) * strength(c) * (c.soil ?? 1),
      );
    for (const e of links) {
      const remaining = this.ny - e.b.j;
      const capacity = e.vertical
        ? (remaining + 0.7) * (e.b.core ? 2.32 : 1.69)
        : 1.24 + 0.163 * remaining;
      add(e, e.k * (u[e.j] - u[e.i]), capacity * strength(e.a) * strength(e.b));
    }
    balanceMoments(this, nodes, links);
    for (const e of [...base, ...links]) {
      const strain = clamp((e.load - 0.85) * 0.44 + e.fatigue * 0.84, 0, 1);
      const c = e.b || e;
      c.strain = Math.max(c.strain, strain);
      if (e.a) e.a.strain = Math.max(e.a.strain, strain);
      if (e.load > 1.003) this.pending.push(e);
    }
  }
  progress(dt) {
    if (!this.pending.length) return null;
    settleJoints(this, dt);
    let failed = false;
    this.fractures = [];
    for (const m of this.pending) {
      const rate = Math.min(5.6, 0.43 + 3.41 * (m.load - 1));
      const toughness =
        0.87 + 0.26 * noise((m.b || m).id * 477 + (m.a?.id || 0) * 13);
      m.fatigue += (dt * rate) / toughness;
      const c = m.b || m;
      c.strain = Math.max(c.strain, Math.min(1, m.fatigue));
      if (m.a) m.a.strain = Math.max(m.a.strain, c.strain * 0.9);
      if (m.fatigue < 1) continue;
      this.fractures.push(m);
      c.fractured = true;
      if (m.a) m.a.fractured = true;
      if (m.a) m.broken = true;
      else m.base = false;
      failed = true;
    }
    this.elasticAge = (this.elasticAge || 0) + dt;
    if (!failed && this.elasticAge < 0.205) return null;
    this.elasticAge = 0;
    const free = this.balance();
    this.update();
    return failed ? free : null;
  }
}
