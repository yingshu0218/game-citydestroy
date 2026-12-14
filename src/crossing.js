import { T, S, U, V, Batch, clamp, road, openWater, uniform } from "./core.js";

// The road surface, curb and girders share a cross section at each joint.
// Each span is one detachable mesh, with separate stay and pier connections.
const Z = -679,
  sand = 0xe6e1d7,
  rail = 0xbcc9d0,
  slate = 0x65727c,
  ivory = 0xfffaed;
const curve = (pts, steps) =>
  new T.CatmullRomCurve3(pts.map((p) => V(...p))).getSpacedPoints(steps);
const flat = (p) => p.clone().setY(0);
const up = V(0, 1, 0);
function add(kind, g, p, size, yaw = 0) {
  const mesh = g.mesh(S.bridgeEnamel, true);
  mesh.geometry.translate(-p.x, -p.y, -p.z);
  mesh.position.copy(p);
  mesh.name = kind;
  mesh.updateMatrixWorld(true);
  const piece = { kind, mesh, p, size, yaw, hp: 1, intact: true, cables: [] };
  S.crossing.parts.push(piece);
  return piece;
}
function roadStrip(path, width, ramp = false) {
  const chain = [],
    w = width / 2;
  const normals = path.map((p, i) =>
    flat(path[Math.min(path.length - 1, i + 1)])
      .sub(flat(path[Math.max(0, i - 1)]))
      .normalize()
      .cross(up),
  );
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1],
      mid = a.clone().lerp(b, 0.5),
      g = new Batch();
    const length = a.distanceTo(b),
      thick = ramp ? 1.52 : 2.55;
    const point = (k, offset, height) =>
      a
        .clone()
        .lerp(b, k)
        .addScaledVector(normals[i].clone().lerp(normals[i + 1], k), offset)
        .addScaledVector(up, height)
        .toArray();
    const band = (l, h, r, k, col, s = 0, e = 1) =>
      g.face(
        point(s, l, h),
        point(s, r, k),
        point(e, r, k),
        point(e, l, h),
        col,
      );
    const line = (d, y, d1, y1, w, c, s = 0, e = 1) =>
      g.line(point(s, d, y), point(e, d1, y1), w, c);
    band(-w, 0, w, 0, 0x535b65);
    band(-w * 0.8, -thick, w * 0.8, -thick, slate);
    for (const s of [-1, 1]) {
      band(s * w, 0, s * w, -0.72, sand);
      band(s * w, -0.72, s * w * 0.8, -thick, 0x99a6ae);
      band(s * (w - 0.84), 0.038, s * (w - 1), 0.038, ivory);
      band(s * w, -0.34, s * w, 0.12, 0xd7e2e4);
      const merge =
        !ramp &&
        (s === 1 ? mid.x > 210 && mid.x < 268 : mid.x > 217 && mid.x < 268);
      if (!merge) {
        line(s * (w - 0.22), 0.27, s * (w - 0.22), 0.27, 0.52, sand);
        line(s * (w - 0.22), 0.96, s * (w - 0.22), 0.96, 0.135, rail);
        for (let l = 0; l < length; l += 3.5)
          line(
            s * (w - 0.22),
            0.47,
            s * (w - 0.22),
            1,
            0.12,
            slate,
            l / length,
            l / length,
          );
      }
      if (!ramp) {
        band(s * 0.69, 0.03, s * 0.87, 0.03, 0xffcb71);
        for (let d of [4, 7.3])
          for (let u = 0; u < length - 2; u += 6.5)
            band(
              s * d,
              0.04,
              s * (d + 0.16),
              0.04,
              ivory,
              u / length,
              Math.min(1, (u + 3.1) / length),
            );
      }
    }
    for (const k of [0, 1]) {
      g.face(
        point(k, -w, 0),
        point(k, w, 0),
        point(k, w * 0.8, -thick),
        point(k, -w * 0.8, -thick),
        0x6b6660,
      );
    }
    if (!ramp) {
      line(0, 0.27, 0, 0.27, 0.54, 0xb7b9b3);
      if (i % 2 === 0) {
        line(0, 0.46, 0, 7.35, 0.17, slate, 0.5, 0.5);
        for (const s of [-1, 1]) {
          line(0, 6.6, s * 2.7, 7.9, 0.13, slate, 0.5, 0.5);
          line(s * 2.48, 7.82, s * 3.88, 7.82, 0.31, ivory, 0.5, 0.5);
        }
      }
    } else if (i % 3 === 0) {
      line(w - 0.3, 0.5, w - 0.3, 5.6, 0.15, slate, 0.5, 0.5);
      line(w - 0.3, 5.6, w - 2.2, 5.6, 0.24, ivory, 0.5, 0.5);
    }
    const el = add(
      ramp ? "匝道" : "桥面",
      g,
      mid.clone().addScaledVector(up, -thick * 0.5),
      V(length, thick, width),
      Math.atan2(a.z - b.z, b.x - a.x),
    );
    Object.assign(el, { a, b, index: i, chain, thick });
    chain.push(el);
  }
  S.crossing.paths.push(chain);
  return chain;
}
function pier(at, big, ramp) {
  const g = new Batch(),
    { x, z } = at,
    y = at.y - (ramp ? 1.52 : 2.55),
    w = ramp ? 3 : big ? 9 : 5;
  if (y < 1.6) return null;
  const depth = openWater(x, z) ? 7 : 0;
  g.base(x, 0, z);
  if (depth) g.box(0, -1.23, 0, w + 5, 3.8, w * 1.98 + 5, 0x979b99);
  for (const s of ramp ? [0] : [-1, 1]) {
    const d = s * (big ? 6 : 5);
    g.box(0, (y - depth) * 0.5, d, w, y + depth, w * 0.78, 0xcac8c2);
    g.box(0, y - 1.6, d, w + 0.4, 1.1, w * 0.89, 0xb2b1ad);
    if (depth) g.box(0, 1.24, d, w + 0.16, 0.8, w * 0.79, 0xdb9945);
  }
  g.box(0, y - 0.8, 0, w + 0.7, 1.6, ramp ? 5.8 : 19.2, sand);
  return add("桥墩", g, V(x, y * 0.5, z), V(w, y, ramp ? 3 : big ? 19 : 13));
}
function pylon(x, base, chain) {
  const g = new Batch().base(x, 0, Z);
  for (const s of [-1, 1]) {
    g.line([0, 14, s * 10], [0, 78, s * 2.9], 3.24, ivory);
    g.line([1.66, 17, s * 10], [1.66, 77, s * 3], 0.22, 0x30718c);
    g.line([-1.66, 17, s * 10], [-1.66, 77, s * 3], 0.22, 0x30718c);
    g.box(0, 78, s * 2.9, 3.24, 1.8, 3.2, 0xd76848);
    g.box(0, 79.3, s * 2.9, 0.63, 0.94, 0.62, 0xffb76a);
  }
  for (const y of [42, 67])
    g.box(0, y, 0, 3.3, 2.25, 2 * (10 - (y - 14) * 0.11), sand);
  const tower = add("桥塔", g, V(x, 46, Z), V(3.2, 64, 15));
  tower.support = [base];
  for (const span of chain) {
    const dx = span.p.x - x;
    if (Math.abs(dx) > 121.51 || span.tower) continue;
    span.tower = tower;
    span.support = [tower];
    const cables = new Batch();
    for (const s of [-1, 1])
      for (const offset of [-0.31, 0.31]) {
        const ax = span.p.x + span.size.x * offset,
          d = Math.abs(ax - x);
        const y = 43 + d * 0.27;
        cables.line(
          [x, y, Z + s * (10 - (y - 14) * 0.11)],
          [ax, 16.3, Z + s * 10.67],
          0.27,
          0xfff5dd,
        );
      }
    const m = cables.mesh(S.bridgeEnamel, false);
    span.cables.push(m);
    tower.cables.push(m);
  }
}
function supports(chain, spacing) {
  let anchors = new Map();
  for (let i = 0; i <= chain.length; i += spacing) {
    const pos = chain[i]?.a || chain.at(-1).b;
    if (Math.abs(pos.z - Z) < 0.001 && pos.x > 210 && pos.x < 636) continue;
    anchors.set(i, pier(pos, false, chain[0].kind === "匝道"));
  }
  for (const el of chain) {
    if (el.tower) continue;
    const i = el.index,
      l = i - (i % spacing);
    el.support = [anchors.get(l), anchors.get(l + spacing)].filter(Boolean);
  }
}
function otherBank() {
  const g = new Batch(),
    origin = V(1150, 0, Z);
  for (let i = 0; i < 80; i++) {
    function p(k, t) {
      const theta = ((i + k) * Math.PI) / 40,
        r =
          t * (1 + 0.043 * Math.sin(theta * 9) + 0.017 * Math.cos(theta * 17));
      return [
        origin.x + 180 * r * Math.cos(theta),
        t === 1 ? -5 : t > 0.69 ? 0.12 : 0,
        origin.z + 125 * r * Math.sin(theta),
      ];
    }
    for (let [s, t, c] of [
      [0, 0.85, 0x678550],
      [0.85, 1, 0xd4ba8c],
    ])
      g.face(p(0, s), p(1, s), p(1, t), p(0, t), c);
  }
  g.box(1130, 0.115, Z, 254, 0.31, 22, 0x545e68);
  for (const side of [-1, 1])
    for (let i = 0; i < 29; i++) {
      const x = 1034 + i * 7,
        z = Z + side * (20 + Math.sin(i * 3.41) * 3);
      const h = 7 + 2 * Math.sin(i * 4);
      g.box(x, h * 0.36, z, 0.75, h * 0.72, 0.75, 0x67533d);
      for (let j = 0; j < 7; j++) {
        const pt = (k) => [
          x + 4.6 * Math.cos((k * 6.283) / 7),
          h * 0.52,
          z + 4.6 * Math.sin((k * 6.283) / 7),
        ];
        g.face(
          pt(j),
          pt(j + 1),
          [x, h * 1.5, z],
          null,
          i % 2 ? 0x345943 : 0x537448,
        );
      }
    }
  g.mesh(S.plain);
}
export function crossing() {
  S.bridgeEnamel = S.plain.clone();
  S.bridgeEnamel.emissive.set(0x302a21);
  const data = new Uint8Array(1024);
  const tex = new T.DataTexture(data, 1024, 1, T.RedFormat);
  U.spanMap = uniform(tex);
  S.crossing = {
    paths: [],
    parts: [],
    lost: 0,
    texture: tex,
    pending: new Set(),
    vehicles: [],
  };
  const main = [];
  function run(from, to, n, y1, y2) {
    for (let i = 0; i < n; i++) {
      const t = i / n,
        s = t * t * (3 - 2 * t);
      main.push(V(from + (to - from) * t, y1 + (y2 - y1) * s, Z));
    }
  }
  run(-65, 155, 10, 0.21, 16.25);
  run(155, 268, 6, 16.25, 16.25);
  run(268, 511, 12, 16.25, 16.25);
  run(511, 636, 6, 16.25, 16.25);
  run(636, 843, 8, 16.25, 16.25);
  run(843, 1020, 8, 16.25, 0.41);
  main.push(V(1020, 0.41, Z));
  const chain = roadStrip(main, 22.4);
  for (const x of [268, 511]) {
    const foundation = pier(V(x, 16.25, Z), true, false);
    pylon(x, foundation, chain);
  }
  supports(chain, 2);
  // A waterfront loop and a separate slip road converge at grade with
  // the existing boulevard. They use the same joint model as the viaduct.
  const exit = curve(
    [
      [253, 16.32, -671],
      [224, 16, -662],
      [192, 14, -650],
      [177, 12, -620],
      [198, 9, -596],
      [224, 7, -602],
      [227, 5, -627],
      [204, 3, -638],
      [173, 1.45, -627],
      [road(-594) + 12, 0.36, -594],
      [road(-549) + 8, 0.21, -549],
    ],
    40,
  );
  const entry = curve(
    [
      [road(-808) + 8, 0.21, -808],
      [road(-774) + 12, 0.52, -774],
      [road(-740) + 24, 3.5, -740],
      [road(-723) + 56, 7.6, -723],
      [300, 10, -717],
      [306, 12, -746],
      [282, 13.7, -759],
      [251, 14.4, -738],
      [222, 15.4, -709],
      [227, 16, -695],
      [253, 16.32, -687],
    ],
    40,
  );
  for (const path of [exit, entry]) supports(roadStrip(path, 7.4, true), 4);
  const surface = new Batch();
  surface.box(-333, 0.015, Z, 540, 0.154, 22.4, 0x535b65);
  for (let x = -600; x < -64; x += 8)
    for (const d of [-7, -3.6, 0.2, 3.6, 7])
      surface.box(
        x,
        0.123,
        Z + d,
        3.54,
        0.06,
        0.153,
        d === 0.2 ? 0xffbe55 : ivory,
      );
  surface.mesh(S.plain, false);
  otherBank();
  reflectBridge();
}
function reflectBridge() {
  const c = S.crossing,
    data = c.texture.image.data;
  data.fill(0);
  for (const e of c.paths[0])
    if (e.intact)
      data.fill(
        255,
        clamp(Math.floor(e.a.x), 0, 1024),
        clamp(Math.ceil(e.b.x), 0, 1024),
      );
  c.texture.needsUpdate = true;
  const towers = c.parts.filter((e) => e.kind === "桥塔");
  U.bridgeTowers ??= uniform(new T.Vector2());
  U.bridgeTowers.value.set(...towers.map((t) => +t.intact));
}
export function bridgeHeight(x, z) {
  if (!S.crossing || z > -540 || z < -820) return -Infinity;
  let y = -Infinity;
  for (const chain of S.crossing.paths)
    for (const e of chain) {
      if (!e.intact || Math.abs(x - e.p.x) > 23 || Math.abs(z - e.p.z) > 23)
        continue;
      const dx = e.b.x - e.a.x,
        dz = e.b.z - e.a.z;
      const k = ((x - e.a.x) * dx + (z - e.a.z) * dz) / (dx * dx + dz * dz);
      if (k < 0 || k > 1) continue;
      if (Math.hypot(x - e.a.x - k * dx, z - e.a.z - k * dz) <= e.size.z * 0.5)
        y = Math.max(y, e.a.y + (e.b.y - e.a.y) * k);
    }
  return y;
}
function detach(e, consume = null) {
  const c = S.crossing;
  if (!e.intact) return;
  e.intact = e.mesh.visible = false;
  e.failAt = null;
  for (const m of e.cables) m.visible = false;
  c.lost++;
  S.bridgeLoss?.(e.weight);
  const mesh = new T.Mesh(e.mesh.geometry.clone(), S.bridgeEnamel);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.position.copy(e.p);
  S.scene.add(mesh);
  S.unlinkSpan?.(e);
  if (consume) consume(mesh, "桥梁");
  else S.dropSpan(e, mesh);
  for (const v of c.vehicles)
    if (!v.gone && v.span === e) {
      removeVehicle(v, consume);
    }
  for (const next of c.parts)
    if (next.intact && next.support?.includes(e)) {
      // Bearing failure travels outwards from the lost support. A second
      // impact or the black hole may still release a section first.
      const lag = 0.09 + Math.min(1.34, next.p.distanceTo(e.p) * 0.0103);
      next.failAt = Math.min(next.failAt ?? Infinity, S.time + lag);
      c.pending.add(next);
    }
  S.shadows = true;
  S.bridgeAlert = S.time + 2.6;
}
export function bridgeFrame() {
  const c = S.crossing;
  let changed = false;
  for (const e of c.pending) {
    if (!e.intact) {
      c.pending.delete(e);
      continue;
    }
    if (S.time < e.failAt) continue;
    detach(e);
    changed = true;
    c.pending.delete(e);
    S.playSound?.("strain", e.p, 0.43);
  }
  if (changed) reflectBridge();
}
export function hitBridge(p, r, power, consume = null) {
  const c = S.crossing;
  if (!c || p.z + r < -825 || p.z - r > -520) return;
  const before = c.lost;
  for (const e of c.parts) {
    if (!e.intact) continue;
    const d = p.clone().sub(e.p).applyAxisAngle(up, -e.yaw);
    const dist = Math.hypot(
      ...d
        .toArray()
        .map((v, i) => Math.max(0, Math.abs(v) - e.size.getComponent(i) * 0.5)),
    );
    if (dist >= r) continue;
    e.hp -= consume
      ? 1
      : (power * (1 - dist / r) ** 0.86) /
        (e.kind === "桥墩" ? 24 : e.kind === "桥塔" ? 31 : 17);
    if (e.hp <= 0) detach(e, consume);
    else {
      const a = e.mesh.geometry.attributes.color;
      e.original ??= a.array.slice();
      for (let j = 0; j < a.array.length; j++)
        a.array[j] = e.original[j] * (0.31 + 0.69 * e.hp);
      a.needsUpdate = true;
    }
  }
  if (c.lost !== before) {
    reflectBridge();
    S.shadows = true;
    S.bridgeAlert = S.time + 2.6;
    if (!consume) S.playSound?.("collapse", p, 0.86);
  }
}
export function restoreBridge() {
  const c = S.crossing;
  for (const e of c.parts) {
    if (e.original) {
      const a = e.mesh.geometry.attributes.color;
      a.array.set(e.original);
      a.needsUpdate = true;
      e.original = null;
    }
    if (!e.intact) S.linkSpan?.(e);
    e.failAt = null;
    e.hp = 1;
    e.intact = e.mesh.visible = true;
    for (const m of e.cables) m.visible = true;
  }
  c.lost = 0;
  c.pending.clear();
  S.bridgeAlert = 0;
  for (const v of c.vehicles) {
    v.gone = false;
    v.x = v.initial;
    v.speed = v.cruise;
  }
  bridgeTraffic(0);
  reflectBridge();
}
const temp = new T.Object3D();
export function setupBridgeTraffic() {
  const c = S.crossing;
  c.cars = new T.InstancedMesh(S.cars.geometry, S.cars.material, 52);
  c.cars.castShadow = c.cars.receiveShadow = true;
  c.cars.frustumCulled = false;
  S.scene.add(c.cars);
  for (let i = 0; i < 52; i++) {
    const face = i % 2 ? 1 : -1,
      lane = (i >> 1) % 3;
    const initial =
      -42 + ((i * 137.21 + Math.sin(i * 21.43) * 11 + 1080) % 1048);
    const color = S.traffic[i].paint;
    const cruise = 17.4 - lane * 2.7;
    c.vehicles.push({
      initial,
      x: initial,
      z: Z + face * (2.36 + 3.33 * lane),
      cruise,
      speed: cruise,
      face,
      color,
      i,
    });
    c.cars.setColorAt(i, color);
  }
  bridgeTraffic(0);
}
function removeVehicle(v, take) {
  if (v.gone) return;
  v.gone = true;
  const mesh = new T.Mesh(S.cars.geometry.clone(), S.plain.clone());
  mesh.geometry.translate(0, -0.8, 0);
  mesh.material.color.copy(v.color);
  mesh.position.copy(v.pos);
  mesh.quaternion.copy(v.q);
  S.scene.add(mesh);
  if (take) take(mesh, "车辆", true);
  else S.dropVehicle(mesh, V(v.face * v.speed, -0.36, 0));
}
export function takeTraffic(center, radius, take) {
  for (const v of S.crossing.vehicles)
    if (!v.gone && v.pos.distanceTo(center) < radius) removeVehicle(v, take);
}
export function bridgeTraffic(dt) {
  const { vehicles, cars, paths } = S.crossing;
  const chain = paths[0];
  const section = (x) => chain.find((e) => e.a.x <= x && e.b.x >= x);
  for (const v of vehicles) {
    if (!v.gone) {
      const look = 10 + v.speed * 0.84;
      const gap = chain.some(
        (e) =>
          (!e.intact || e.failAt) &&
          (v.face > 0 ? e.a.x - v.x : v.x - e.b.x) >= 0 &&
          (v.face > 0 ? e.a.x - v.x : v.x - e.b.x) < look,
      );
      const car = vehicles.some(
        (other) =>
          other !== v &&
          !other.gone &&
          other.z === v.z &&
          (other.x - v.x) * v.face > 0 &&
          (other.x - v.x) * v.face < 7 + v.speed * 0.59,
      );
      const max = v.cruise * (1 - 0.37 * S.rain);
      v.speed = clamp(v.speed + (gap || car ? -9.2 : 3.35) * dt, 0, max);
      v.x += dt * v.face * v.speed;
      if (v.x > 1016) v.x = -61;
      if (v.x < -61) v.x = 1016;
      const span = (v.span = section(v.x));
      if (!span.intact) v.gone = true;
      else {
        const slope = (span.b.y - span.a.y) / (span.b.x - span.a.x);
        const y = span.a.y + slope * (v.x - span.a.x) + 0.05;
        temp.position.set(v.x, y, v.z);
        temp.rotation.set(
          Math.atan(slope) * v.face,
          (-v.face * Math.PI) / 2,
          0,
          "YXZ",
        );
        temp.scale.setScalar(1);
        v.pos = V(v.x, y + 0.8, v.z);
        v.q = temp.quaternion.clone();
      }
    }
    if (v.gone) temp.scale.setScalar(0);
    temp.updateMatrix();
    cars.setMatrixAt(v.i, temp.matrix);
  }
  cars.instanceMatrix.needsUpdate = true;
}
