import { roadDepth } from "./climate.js";
import { setupWardens, guardSites } from "./wardens.js";
import {
  crossing,
  bridgeHeight,
  setupBridgeTraffic,
  bridgeTraffic,
} from "./crossing.js";
import { landmarks, breakwater, roofline } from "./landmarks.js";
import { design, residence, highrise, carDetails, hull } from "./models.js";
import {
  T,
  V,
  S,
  U,
  Batch,
  clearMesh,
  clamp,
  mix,
  rand,
  pick,
  PI,
  road,
  beachGaps,
  reef,
  coast,
} from "./core.js";
import { waterHeight } from "./weather.js";
const wall = 0xf9f4e8,
  trim = 0xffeed3,
  asphalt = 0x505562,
  white = 0xf5ebd7;
const groups = new Set(),
  cars = [],
  boats = [],
  flags = [];
function addBuilding(x, z, w, d, h, tile, villa = false, tower = false) {
  const key = Math.floor(z / 112) * 256 + Math.floor(x / 116);
  if (!S.blocks.has(key)) S.blocks.set(key, { list: [], mesh: null });
  const block = S.blocks.get(key);
  const b = {
    loss: 0,
    structure: null,
    x,
    z,
    w,
    d,
    h,
    top: h,
    tile,
    block,
    villa,
    tower,
    roof: villa ? rand(2, 3.8) : 0,
    tone: pick([0xfffaf5, 0xf0f0f3, 0xf5e8d8, 0xffffff, 0xeee7d9]),
    index: S.houses.length,
  };
  b.style = design(b);
  b.shellH = b.h;
  if (b.style === "terrace" || b.style === "arcade") b.roof = 1.27;
  if (b.style === "cascade" || b.style === "office") {
    b.h += b.style === "cascade" ? 20.4 : 6.8;
    b.top = b.h;
  }
  block.list.push(b);
  S.houses.push(b);
  groups.add(block);
  indexBuilding(b);
  return b;
}
function indexBuilding(b) {
  const { w, d, x, z } = b;
  for (
    let i = Math.floor((x - w / 2 - 2) / 32);
    i <= Math.floor((x + w / 2 + 2) / 32);
    i++
  )
    for (
      let j = Math.floor((z - d / 2 - 2) / 32);
      j <= Math.floor((z + d / 2 + 2) / 32);
      j++
    ) {
      const k = (i + 64) * 2048 + j;
      if (!S.grid.has(k)) S.grid.set(k, []);
      S.grid.get(k).push(b);
    }
  return b;
}
// Form a small public square from four adjacent plots and move three
// cottages into vacant lots. Preserve the seeded layout of all other blocks.
function setLandmarks() {
  const find = (x, z) =>
    S.houses.reduce((a, b) =>
      Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a,
    );
  const parcels = [find(-49, 6), find(-46, -138), find(-30, -258)];
  const spare = [find(-68, -138), find(-45, -162), find(-67, -162)];
  for (const [i, b] of spare.entries()) {
    [b.x, b.z] = [
      [-50, -66],
      [-27, 150],
      [-155, 102],
    ][i];
  }
  const light = landmarks[3];
  parcels.push(addBuilding(light.x, light.z, light.w, light.d, light.h, 1));
  S.landmarks = parcels;
  for (const [i, b] of parcels.entries()) {
    const lot = landmarks[i];
    Object.assign(b, lot, {
      landmark: true,
      roofline,
      top: lot.h,
      shellH: lot.h,
      villa: false,
      tower: false,
      roof: 0,
      tile: 1,
    });
  }
  S.trees = S.trees.filter(
    (t) =>
      ![...parcels, ...spare].some(
        (b) =>
          Math.abs(t.x - b.x) < b.w / 2 + 0.72 &&
          Math.abs(t.z - b.z) < b.d / 2 + 0.72,
      ),
  );
  // Reserve the entire width of the landward approach between blocks.
  for (const b of S.houses)
    if (Math.abs(b.z + 679) < 32)
      b.z = -679 + Math.sign(b.z + 679) * (15.5 + b.d * 0.5);
  S.grid.clear();
  for (const b of S.houses) {
    const key = Math.floor(b.z / 112) * 256 + Math.floor(b.x / 116);
    if (!S.blocks.has(key)) S.blocks.set(key, { list: [], mesh: null });
    const block = S.blocks.get(key);
    if (b.block !== block) {
      b.block.list.splice(b.block.list.indexOf(b), 1);
      block.list.push(b);
      groups.add(block);
      b.block = block;
    }
    indexBuilding(b);
  }
}
function roof(batch, b, y) {
  let { w, d, roof } = b;
  const l = w * 0.5 + 0.71,
    f = d * 0.5 + 0.71,
    mid = Math.max(0.31, l - f * 0.72);
  const corners = [
      [-l, y, f],
      [l, y, f],
      [l, y, -f],
      [-l, y, -f],
    ],
    a = [-mid, y + roof, 0],
    c = [mid, y + roof, 0];
  const tiles = [0xffdcc6, 0xffccb9, 0xcfa88f, 0xe89c7a, 0xffede0, 0xeabbac][
    b.index % 6
  ];
  const u = l / 3.15,
    v = f / 6.1;
  batch.face(corners[0], corners[1], c, a, tiles, 7, 1, 1, 0, 0, [
    0,
    0,
    u,
    0,
    u * 0.5 + mid / 6.3,
    v,
    u * 0.5 - mid / 6.3,
    v,
  ]);
  batch.face(corners[2], corners[3], a, c, tiles, 7, 1, 1, 0, 0, [
    0,
    0,
    u,
    0,
    u * 0.5 + mid / 6.3,
    v,
    u * 0.5 - mid / 6.3,
    v,
  ]);
  batch.face(corners[1], corners[2], c, null, tiles, 7, 1, 1, 0, 0, [
    0,
    0,
    2 * v,
    0,
    v,
    v,
  ]);
  batch.face(corners[3], corners[0], a, null, tiles, 7, 1, 1, 0, 0, [
    0,
    0,
    2 * v,
    0,
    v,
    v,
  ]);
  const cap = 0xc65b33;
  batch.line(a, c, 0.28, cap);
  for (let j = 0; j < 4; j++)
    batch.line(corners[j], j === 0 || j === 3 ? a : c, 0.205, cap);
  batch.box(0, y - 0.16, 0, w + 1.35, 0.31, d + 1.35, 0xc99472);
  batch.box(0, y - 0.48, 0, w + 0.79, 0.27, d + 0.79, trim);
}
function sail(g, b, lo, hi) {
  const n = S.soft ? 25 : 36,
    H = b.h;
  const point = (u, y, r = 1) => {
    const a = 2 * PI * u,
      k = y / H,
      s = Math.sin(a),
      c = Math.cos(a);
    const taper = 1 - 0.23 * k ** 3;
    return [
      (c * taper * r - 0.18 * k * k) * b.w * 0.5,
      y - Math.pow(k, 8) * H * 0.102 * (1 + c),
      s * r * b.d * 0.5 * (1 - 0.46 * k * k),
    ];
  };
  for (let i = 0; i < n; i++) {
    let u = i / n,
      v = (i + 1) / n;
    for (let y = lo; y < hi - 0.05; y += 3.8) {
      let top = Math.min(y + 3.8, hi),
        a = point(u, y),
        d = point(u, top),
        c = point(v, top),
        f = point(v, y);
      g.face(f, a, d, c, 0xffffff, 0, 1, 1, 0, 0, [
        (i + 1) / 5,
        y / 22.8,
        i / 5,
        y / 22.8,
        i / 5,
        top / 22.8,
        (i + 1) / 5,
        top / 22.8,
      ]);
      if (i % 4 === 0)
        g.line(
          point(u, y, 1.005),
          point(u, top, 1.005),
          i === 18 || i === 0 ? 0.73 : 0.21,
          0xc7d2da,
        );
      if (y % 19 < 0.2 || y > H * 0.77 || y === 0)
        g.line(
          point(u, y, 1.004),
          point(v, y, 1.004),
          y > H * 0.77 ? 0.51 : 0.33,
          0xe3e4dd,
        );
    }
    g.face(
      point(u, hi),
      point(v, hi),
      [-b.w * 0.09, hi - H * 0.105 * (hi / H) ** 8, 0],
      null,
      0xabc4d8,
      -1,
    );
    g.line(point(u, hi, 1.009), point(v, hi, 1.009), 0.91, 0xf0ece0);
  }
  if (lo === 0)
    g.box(0, 4, 0, b.w + 0.8, 8, b.d + 1.3, 0xe8e8e4, 0, 0.39, 3, trim);
}
export function geometryFor(g, b, lo, hi) {
  if (hi - lo < 0.1) return;
  if (b.landmark) return b.draw(g);
  if (b.tower) {
    sail(g, b, lo, hi);
    return;
  }
  const { w, d, villa, tone, tile } = b;
  const h = b.shellH ?? b.h;
  hi = h;
  const f = villa ? h : tile === 0 ? 22.8 : 20.4,
    u = villa ? 1 : Math.max(1, Math.round(w / 20));
  g.box(
    0,
    (lo + hi) * 0.5,
    0,
    w,
    hi - lo,
    d,
    tone,
    tile,
    (hi - lo) / f,
    u,
    0x827767,
    lo / f,
  );
  if (villa) {
    if (hi === h && b.style !== "arcade" && b.style !== "terrace")
      roof(g, b, h + 0.46);
    residence(g, b);
    if (lo === 0) {
      g.box(0, 0.27, 0, w + 0.33, 0.52, d + 0.4, 0xb7a58d);
      g.box(0, 0.17, d * 0.5 + 0.5, w * 0.38, 0.33, 1.5, 0xc3b39f);
    }
    if (b.z > -210 && b.x > -220) {
      for (let i = 1; i < 3; i++) {
        let y = (i * h) / 3;
        if (y > lo && y < hi) g.box(0, y, 0, w + 0.48, 0.19, d + 0.47, trim);
      }
      for (let i of [-1, 1])
        for (let j of [-1, 1])
          g.box(
            i * (w / 2 - 0.22),
            (hi + lo) / 2,
            j * (d / 2 - 0.22),
            0.57,
            hi - lo,
            0.57,
            trim,
          );
    }
  } else {
    if (tile !== 0 && w > 20) {
      for (let i of [-1, 1])
        g.box(
          (w / 2 - 0.28) * i,
          (lo + hi) / 2,
          0,
          1.14,
          hi - lo,
          d + 0.51,
          wall,
          tile,
          (hi - lo) / f,
          u,
          wall,
          lo / f,
        );
      if (w > 27) g.box(0, (lo + hi) / 2, 0, 1.08, hi - lo, d + 0.73, wall);
    }
    if (lo === 0)
      g.box(
        0,
        1.77,
        0,
        w + 0.93,
        3.54,
        d + 0.93,
        0xe0d5c9,
        0,
        0.16,
        u + 1,
        0xddd2bb,
      );
    if (hi === h) {
      g.box(0, h, 0, w + 0.66, 0.74, d + 0.66, 0xe7ded4);
      highrise(g, b);
      if (h === b.h) g.box(0, h + 1.79, 0, w * 0.51, 3.38, d * 0.41, 0xcfcac3);
      if (h === b.h)
        g.box(w * 0.36, h + 0.92, d * 0.24, w * 0.17, 1.42, d * 0.23, 0xa3a5a4);
      if (h === b.h && b.index % 4 === 0)
        g.box(-w * 0.1, h + 5, 0, 0.49, 9, 0.49, 0xaaa19b);
    }
  }
}
export function dirty(b) {
  // Leave the untouched scenery batched. During a failure only the affected
  // building is remeshed. On reset it goes back into its original batch.
  if (b.structure && !b.homeBlock && b.block.ranges) {
    const block = (b.homeBlock = b.block);
    block.list.splice(block.list.indexOf(b), 1);
    groups.add(block);
    b.block = { list: [b], mesh: null };
    S.blocks.set(b, b.block);
  } else if (!b.structure && b.homeBlock) {
    clearMesh(b.block.mesh);
    groups.delete(b.block);
    S.blocks.delete(b);
    b.block = b.homeBlock;
    b.homeBlock = null;
    b.block.list.push(b);
  }
  groups.add(b.block);
}
// A raid may damage several neighbours in consecutive frames. Keep the
// pristine vertices on the GPU. Only the indices of still-intact buildings
// belong to this draw call. The rest now have their own deformable meshes.
function refreshBatch(block) {
  const geo = block.mesh.geometry,
    index = geo.index;
  const original = (block.pristine ??= index.array.slice());
  let count = 0;
  for (const { b, start, end } of block.ranges) {
    if (b.block !== block) continue;
    index.array.set(original.subarray(start, end), count);
    count += end - start;
  }
  geo.setDrawRange(0, count);
  index.clearUpdateRanges();
  if (count) {
    index.addUpdateRange(0, count);
    index.needsUpdate = true;
  }
  if (count === original.length) block.pristine = null;
}
export function rebuild() {
  if (!groups.size) return;
  for (let block of groups) {
    if (block.ranges) {
      refreshBatch(block);
      continue;
    }
    clearMesh(block.mesh);
    const g = new Batch();
    if (block.list.length > 1) block.ranges = [];
    for (const b of block.list)
      if (b.top > 0) {
        g.base(b.x, 0, b.z);
        const start = g.idx.length;
        if (b.structure) b.structure.draw(g, block.list.length === 1);
        else geometryFor(g, b, 0, b.h);
        block.ranges?.push({ b, start, end: g.idx.length });
      }
    block.mesh = g.p.length ? g.mesh() : null;
  }
  groups.clear();
  S.shadows = true;
}
function tree(x, z, type, h, base = 0) {
  const t = { x, z, type, h, y: base, dead: false, tilt: 0, dx: 0, dz: 0 };
  S.trees.push(t);
}
function district() {
  S.blocks = new Map();
  S.grid = new Map();
  addBuilding(-144, -344, 51, 46, 143, 0, false, true);
  addBuilding(-116, -434, 45, 43, 129, 0, false, true);
  for (let k = 0; k < 4; k++) addBuilding(-112 + k * 21, -293, 19, 23, 11, 0);
  for (let z = 270; z > -666; z -= 24) {
    const corner = (270 - z) % 96 === 0;
    for (let i = 0; i < 8; i++) {
      if (z < -228 && i >= 4) continue;
      if (i > 4 && z < -145) continue;
      const x =
        road(z) -
        31.8 -
        i * 22.2 -
        (i >= 3 ? 7 : 0) -
        (i >= 6 ? 7 : 0) +
        rand(-1, 1);
      if (z < -235 && x < -63 && x > -189 && z > -500) continue;
      if (z < -360 && i > 1) continue;
      if (corner) continue;
      const villa = (z > -219 && i < 6) || (z > -367 && i < 2);
      if (rand() < 0.09) {
        for (let j = 0; j < 7; j++)
          tree(x + rand(-8, 8), z + rand(-8, 8), pick([0, 2, 3]), rand(6, 16));
        continue;
      }
      const b = addBuilding(
        x,
        z,
        rand(13.7, 17.5),
        rand(12.4, 17.7),
        villa
          ? pick([7.7, 9.3, 10.6, 11.3, 12.4])
          : Math.floor(rand(4, 11)) * 3.4,
        villa ? pick([4, 4, 5, 6]) : pick([1, 1, 2, 3]),
        villa,
      );
      tree(x + 9.4, z + rand(-8, 8), pick([0, 2]), rand(7, 14));
      tree(x - rand(-4, 7), z + 10, pick([0, 2]), rand(8, 15));
      if (i < 3) {
        tree(x + 9, z - 8, 3, rand(2.4, 4.2));
        tree(x - 9, z - 7, 0, rand(8, 13));
      }
    }
  }
  for (let z = 287; z > -853; z -= 43) {
    for (let x = -573; x < road(z) - 48; x += 42) {
      if (z > -218 && x > road(z) - 229) continue;
      if (z <= -218 && z > -397 && x > road(z) - 145) continue;
      if (z <= -397 && z > -652 && x > road(z) - 92) continue;
      if (
        (Math.abs(x + 143) < 51 && Math.abs(z + 344) < 71) ||
        (Math.abs(x + 116) < 46 && Math.abs(z + 434) < 55) ||
        (Math.abs(x + 100) < 80 && Math.abs(z + 291) < 28)
      )
        continue;
      const floors = Math.floor(rand(8, 27)),
        height = floors * 3.4;
      if (rand() < 0.095) continue;
      const glass = rand() < 0.11;
      addBuilding(
        x + rand(-2, 2),
        z + rand(-2, 2),
        rand(21, 32),
        rand(19, 29),
        glass ? height * 1.12 : height,
        glass ? 0 : pick([1, 1, 2, 3]),
      );
      tree(x + 17, z + 5, 0, rand(9, 17));
      tree(x - 8, z - 16, 2, rand(6, 14));
    }
  }
  for (let i = 0; i < 130; i++) {
    const x = rand(-330, 4),
      z = rand(-518, -248);
    if (
      !S.houses.some(
        (b) =>
          Math.abs(b.x - x) < b.w * 0.5 + 1 &&
          Math.abs(b.z - z) < b.d * 0.5 + 1,
      ) &&
      x < road(z) - 17
    )
      tree(x, z, pick([0, 0, 2]), rand(8, 19));
  }
  for (let i = 0; i < 125; i++) {
    const z = rand(-232, 185);
    const x = road(z) - rand(17.6, 20);
    tree(x, z, 3, rand(1.5, 4.9));
  }
  for (let i = 0; i < 36; i++)
    tree(rand(-94, -24), rand(35, 51), pick([0, 2, 3]), rand(5, 13));
  setLandmarks();
  rebuild();
}
function ribbon(g, z, z1, x, x1, left, right, y, col, id = -1) {
  g.face(
    [x + left, y, z],
    [x + right, y, z],
    [x1 + right, y, z1],
    [x1 + left, y, z1],
    col,
    id,
  );
}
function streets() {
  S.poles = [];
  const g = new Batch(),
    p = new Batch(),
    rails = new Batch();
  for (let z = 360; z > -980; z -= 4) {
    let z1 = z - 4,
      x = road(z),
      x1 = road(z1),
      s = coast(z),
      s1 = coast(z1);
    ribbon(g, z, z1, x, x1, -1500, -13, -0.055, 0x9a9989, 9);
    ribbon(g, z, z1, x, x1, -13, 13, 0.003, asphalt, 8);
    ribbon(g, z, z1, x, x1, 13, 21, 0.14, 0xd3c3b0, 9);
    ribbon(g, z, z1, x, x1, -18, -13, 0.14, 0xb8b1a1, 9);
    g.face(
      [x + 21, 0.13, z],
      [s, -2.14, z],
      [s1, -2.14, z1],
      [x1 + 21, 0.13, z1],
      0xe8c59d,
      8,
    );
    g.face(
      [s, -2.14, z],
      [s + 7, -4, z],
      [s1 + 7, -4, z1],
      [s1, -2.14, z1],
      0xb8a689,
      8,
    );
    ribbon(g, z, z1, x, x1, -1.23, 1.23, 0.155, 0x626e38, 8);
    for (let a of [-13, -1.3, 1.3, 13]) {
      ribbon(g, z, z1, x, x1, a - 0.13, a + 0.13, 0.17, 0xdedacc);
      let b = a - 0.12;
      g.face(
        [x + b, 0, z],
        [x + b, 0.17, z],
        [x1 + b, 0.17, z1],
        [x1 + b, 0, z1],
        0xccc6b5,
      );
    }
    for (let a of [-12.46, 12.46, -1.73, 1.73])
      ribbon(
        g,
        z,
        z1,
        x,
        x1,
        a - 0.072,
        a + 0.072,
        0.024,
        Math.abs(a) < 3 ? 0xffbe55 : 0xf5f2e7,
      );
    if (z % 8 === 0)
      for (let a of [-8.98, 8.98, 5.3, -5.3])
        ribbon(g, z, z - 3, x, road(z - 3), a - 0.075, a + 0.075, 0.026, white);
    if (z >= -272) {
      for (let a of [-90, -163])
        ribbon(g, z, z1, x, x1, a - 4, a + 4, 0.032, 0x676772, 8);
      if (z % 8 === 0)
        for (let a of [-90, -163])
          ribbon(
            g,
            z,
            z - 3,
            x,
            road(z - 3),
            a - 0.075,
            a + 0.075,
            0.055,
            white,
          );
    }
    if (z % 12 === 0) {
      if (Math.abs(((((z + 23) % 96) + 96) % 96) - 0) > 7)
        tree(x, z, 1, rand(7.7, 11.8), 0.13);
      tree(x + 14.45, z - 1, 1, rand(9, 13), 0.18);
      tree(x - 14.77, z, 1, rand(8, 11), 0.15);
    }
    if (z % 4 === 0 && z > -510) {
      tree(x + 0.1, z, pick([3, 3, 2]), rand(1.05, 1.85), 0.16);
      const opening = beachGaps.some((center) => Math.abs(center - z - 2) < 6);
      // Leave a clear connection to the shore. Preserve the seed sequence.
      const shrubZ = z + 2 + (opening ? 12 : 0);
      tree(
        road(shrubZ - 2) + (opening ? 16.57 : 14.3),
        shrubZ,
        3,
        rand(1.22, 2.1),
        0.16,
      );
      if (
        !beachGaps.some((center) => Math.abs(center - z + 2) < 8) &&
        !guardSites.some((q) => Math.abs(q - z + 2) < 15)
      ) {
        rails.box(x + 20.4, 0.84, z, 0.2, 1.48, 0.2, 0x696768);
        for (const y of [0.51, 1.4])
          rails.line([x + 20.4, y, z], [x1 + 20.4, y, z1], 0.086, 0x66636a);
      }
    }
    if (z % 24 === 0) {
      for (let j of [-1, 1]) {
        let px = x + 13.4 * j;
        const post = {
          x: px,
          z,
          side: j,
          base: p.t.length,
          tilt: 0,
          velocity: 0,
          wrecked: false,
        };
        S.poles.push(post);
        p.box(px, 4.09, z, 0.145, 7.9, 0.145, 0x51515a);
        p.box(px, 0.7, z, 0.32, 1.4, 0.32, 0x55535a);
        p.line([px, 7.12, z], [px - 1.6 * j, 8.59, z], 0.13, 0x747478);
        p.box(px - 1.97 * j, 8.54, z, 1.31, 0.24, 0.48, 0xd1d2c8);
        p.box(px + j * 0.46, 6.52, z, 1.04, 0.075, 0.08, 0x5a5553);
        p.box(px - 1.95 * j, 8.392, z, 1.08, 0.08, 0.374, 0xffe6aa);
        p.box(px, 1.46, z, 0.219, 0.138, 0.222, 0xe68c47);
        post.end = p.t.length;
        if (j === 1) {
          post.phase = rand(0, 5);
          flags.push(post);
        }
      }
    }
  }
  for (let z = 270; z > -225; z -= 96) {
    let x = road(z);
    g.base(x, 0, z);
    g.box(-306, -0.04, 0, 588, 0.15, 10.8, 0x68676a);
    for (let j = 0; j < 11; j++)
      g.box(-22.5 - j * 25, 0.043, 0, 4, 0.02, 0.145, white);
    g.base();
    for (let j = 0; j < 23; j++) {
      const a = -11.9 + j * 1.06;
      if (Math.abs(a) < 1.55) continue;
      ribbon(
        g,
        z + 2,
        z - 2,
        road(z + 2),
        road(z - 2),
        a - 0.32,
        a + 0.32,
        0.052,
        0xece7da,
      );
    }
    for (const j of [1, -1]) {
      const k = z - 3.5 * j;
      ribbon(
        g,
        k + 0.21,
        k - 0.21,
        road(k + 0.21),
        road(k - 0.21),
        7 * j - 5.3,
        7 * j + 5.3,
        0.04,
        white,
      );
    }
  }
  g.mesh(S.mat, false, true);
  S.postMesh = p.mesh(S.plain);
  S.postSource = S.postMesh.geometry.attributes.position.array.slice();
  rails.mesh(S.plain, false, true);
  const f = new Batch();
  for (const a of flags) {
    a.flag = f.t.length;
    for (let j = 0; j < 8; j++) {
      let h = 6.48 - 0.273 * j;
      f.face(
        [a.x, h - 0.28, a.z],
        [a.x + 0.95, h - 0.28, a.z],
        [a.x + 0.95, h, a.z],
        [a.x, h, a.z],
        j === 5 ? 0xffd350 : j === 6 ? 0xffe6a3 : 0xf4512c,
      );
    }
  }
  const fm = f.mesh(S.plain.clone());
  S.flagMesh = fm;
  S.flagSource = fm.geometry.attributes.position.array.slice();
  fm.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader =
      "uniform float tick;uniform vec2 flow;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
  #include <begin_vertex>
  float sag=max(0.,6.48-position.y)*.45*smoothstep(2.6,4.,position.y);
  float speed=length(flow);
  float strain=speed/(speed+16.);
  vec2 dir=flow/(speed+.02);
  float ripple=sin(9.*sag-tick*6.+position.z)+.37*sin(18.*sag-10.6*tick+position.x);
  transformed.xz+=sag*(1.97*dir*strain+vec2(dir.y,-dir.x)*ripple*(.09+.39*strain));
  transformed.y+=sag*(1.-sqrt(max(.0,1.-strain*strain)))*2.21;`,
      );
  };
}
function bridge() {
  crossing();
  S.bridgeHeight = bridgeHeight;
  S.trees = S.trees.filter(
    (t) =>
      !(
        Math.abs(t.z + 679) < 15 ||
        (t.z < -541 &&
          t.z > -820 &&
          t.x > road(t.z) - 1 &&
          t.x < road(t.z) + 23) ||
        bridgeHeight(t.x, t.z) > -1
      ),
  );
  for (let i = 0; i < 16; i++) {
    let x = i === 0 ? 87 : i === 1 ? 145 : rand(120, 670),
      z = i === 0 ? -37 : i === 1 ? -178 : rand(-640, 196);
    if (x < coast(z) + 20) x += 60;
    const boat = new Batch();
    hull(boat, i);
    if (i % 3 !== 2) {
      boat.box(0, 7, 0, 0.16, 14, 0.18, 0xd0cec7);
      boat.face(
        [-0.22, 2.45, 0],
        [-5, 2.6, 0.45],
        [-0.2, 14, 0],
        null,
        0xfffdef,
      );
      boat.face(
        [0.14, 2.33, 0],
        [0.12, 12, 0],
        [4.54, 2.7, 0.32],
        null,
        0xf0e3c2,
      );
      boat.face(
        [-0.24, 3.21, 0.15],
        [-4.67, 3.3, 0.48],
        [-4.41, 4.02, 0.47],
        [-0.24, 3.9, 0.18],
        0xbb441d,
      );
    }
    const m = boat.mesh(S.plain, false);
    const wake = new T.Mesh(
      new T.PlaneGeometry(34, 12),
      new T.ShaderMaterial({
        uniforms: U,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        vertexShader:
          "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:
          "varying vec2 v;uniform float tick;uniform sampler2D grain;void main(){float n=texture2D(grain,vec2(v.x*.14+tick*.017,v.y*.12)).x;float d=abs(v.y-.5);float mask=1.-smoothstep(.0,.088,abs(d-(1.-v.x)*.46));gl_FragColor=vec4(.9,.98,1.,v.x*(mask+.21*(1.-smoothstep(.1,.4,d)))*n);}",
      }),
    );
    wake.position.set(-20, 0.36, 0);
    wake.rotation.x = -PI / 2;
    m.add(wake);
    m.position.set(x, 0, z);
    m.rotation.y = rand(-0.4, 0.72);
    boats.push({
      m,
      pitch: 0,
      pitchV: 0,
      drift: V(),
      speed: i % 3 === 2 ? 3.7 : 1.04,
      x,
      z,
    });
  }
}
function traffic() {
  S.boats = boats;
  const g = new Batch();
  g.box(0, 0.63, 0, 1.83, 0.77, 4.32, 0xffffff);
  g.box(0, 1.17, 0.1, 1.58, 0.65, 1.96, 0x3c4653);
  for (let j of [-1, 1]) {
    const a = [-0.828, 1.01, j * 1.54],
      b = [0.828, 1.01, j * 1.54],
      c = [0.738, 1.55, j * 0.93],
      d = [-0.738, 1.55, j * 0.93];
    g.face(a, b, c, d, 0x3b4e60);
    g.face(a, d, [-0.82, 1.02, j * 0.92], null, 0x26374a);
    g.face(b, c, [0.82, 1.02, j * 0.92], null, 0x26374a);
  }
  g.box(0, 1.53, 0.042, 1.55, 0.09, 1.97, 0xf5f6f8);
  g.box(0, 0.59, 2.17, 0.61, 0.215, 0.072, 0xe5eaff);
  g.box(0, 0.39, 0, 1.89, 0.16, 4.41, 0x32353b);
  for (let s of [-1, 1]) {
    g.box(s * 0.84, 1.22, 0.11, 0.08, 0.56, 0.14, 0xeeeeee);

    g.box(s * 0.61, 0.71, 2.18, 0.37, 0.22, 0.07, 0xff2e17);
    g.box(s * 0.61, 0.71, -2.18, 0.38, 0.22, 0.07, 0xfffbdf);
  }
  carDetails(g);
  let c = new T.InstancedMesh(g.geo(), S.plain, 78);
  c.castShadow = true;
  c.receiveShadow = true;
  c.frustumCulled = false;
  for (let i = 0; i < 78; i++) {
    const j = i % 6,
      s = j < 3 ? -1 : 1;
    cars.push({
      z: rand(-624, 292),
      s,
      x: s * (3.47 + 3.55 * (i % 3)),
      v: 10 + (i % 3) * 1.48,
    });
    c.setColorAt(
      i,
      new T.Color(
        pick([
          0xfefefa, 0xf9f7f6, 0xffc533, 0x8c939b, 0x556b82, 0x394252, 0xfe6643,
          0x64babe,
        ]),
      ),
    );
  }
  S.cars = c;
  S.scene.add(c);
  S.traffic = cars;
  S.carX = (a) => road(a.z) + a.x;
  for (let j = 0; j < cars.length; j++) {
    let color = new T.Color();
    c.getColorAt(j, color);
    cars[j].paint = color;
  }
}
const temp = new T.Object3D();
function vegetation() {
  const geom = new T.PlaneGeometry(1, 1, 1, S.soft ? 2 : 3);
  geom.translate(0, 0.5, 0);
  const m = new T.MeshBasicMaterial({
    map: S.textures.trees,
    alphaTest: 0.39,
    side: T.DoubleSide,
  });
  const inject = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader =
      "uniform float tick;uniform vec2 flow;\n" +
      shader.vertexShader
        .replace(
          "#include <uv_vertex>",
          `
   #include <uv_vertex>
   float k=instanceMatrix[0][3];
   const float inset=.012;
   float yl=k<.5?.083:k<1.5?.035:k<2.5?.05:.07;
   vMapUv=vec2(mod(k,2.)+inset+uv.x*(1.-2.*inset),1.-floor(k*.5)+yl+uv.y*(.99-yl))*.5;`,
        )
        .replace(
          "#include <project_vertex>",
          `
   vec4 sim=instanceMatrix*vec4(transformed,1.);
   sim.w=1.;
   float h=length(instanceMatrix[1].xyz);
   float swing=sin(tick*2.4+sim.z*.45)+.39*sin(tick*4.8+sim.x*.9);
   vec2 anchor=instanceMatrix[3].xz;
   float u=dot(anchor,vec2(.036,.017))+tick*1.12;
   float band=1.+.123*sin(u)+.079*sin(anchor.y*.049-tick*1.55+anchor.x*.012)+.047*sin(2.35*u);
   float upright=smoothstep(.15,.95,instanceMatrix[1].y/h);
   vec2 bend=position.y*position.y*h*(k<.5?.0063:.0051)*flow*band*upright*(1.+swing*.26);
   sim.xz+=bend;
   sim.y-=.53*dot(bend,bend)/h;
   vec4 mvPosition=viewMatrix*sim;
   gl_Position=projectionMatrix*mvPosition;`,
        );
  };
  m.onBeforeCompile = inject;
  let mesh = new T.InstancedMesh(geom, m, S.trees.length);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.customDepthMaterial = new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking,
    map: S.textures.trees,
    alphaTest: 0.54,
    side: T.DoubleSide,
  });
  mesh.customDepthMaterial.onBeforeCompile = inject;
  S.treeMesh = mesh;
  S.scene.add(mesh);
  S.lastYaw = 999;
}
export function refreshShadows() {
  const data = new Uint8Array(1536 ** 2);
  function spot(x, z, rx, rz) {
    x += 768;
    z += 960;
    for (let j = Math.floor(z - rz); j < z + rz; j++)
      for (let i = Math.floor(x - rx); i < x + rx; i++) {
        const f = 1 - ((x - i) / rx) ** 2 - ((z - j) / rz) ** 2;
        if (f > 0) {
          const n = j * 1536 + i;
          data[n] = Math.max(data[n], 220 * f * f);
        }
      }
  }
  for (const t of S.trees)
    if (!t.consumed)
      spot(t.x, t.z, Math.max(1.7, t.h * 0.48), Math.max(1.7, t.h * 0.45));
  for (const b of S.houses) if (b.top) spot(b.x, b.z, b.w * 1.41, b.d * 1.41);
  const tex = new T.DataTexture(data, 1536, 1536, T.RedFormat);
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  if (U.occlusion) {
    U.occlusion.value.dispose();
    U.occlusion.value = tex;
  } else U.occlusion = { value: tex };
}
// The edge of the playable city is backed by coastal foothills. Shared
// vertices keep the ridges continuous in wide airborne views.
function foothills() {
  const g = new T.BufferGeometry(),
    verts = [],
    colors = [],
    tri = [];
  const nx = 150,
    nz = 156;
  const green = new T.Color(0x466344),
    gold = new T.Color(0x809058);
  const c = new T.Color(),
    up = new T.Color(0x557268);
  const { sin, cos } = Math;
  for (let j = 0; j <= nz; j++) {
    const z = j * 13 - 1339;
    for (let i = 0; i <= nx; i++) {
      const x = i * 13 - 1477;
      const edge = Math.max(-x - 615, z - 339, -873 - z);
      const inland = Math.min(
        road(clamp(z, -912, 336)) -
          26 -
          x +
          Math.max(0, edge) * 0.16 +
          12 * sin(z * 0.042),
        x + 1475,
        z + 1338,
        680 - z,
      );
      const w = clamp((edge + 12 * sin(0.045 * (x + z))) / 168, 0, 1);
      const mask = clamp(inland / 85, 0, 1);
      const ripple =
        sin(x * 0.057 + sin(z * 0.12)) * cos(z * 0.063) +
        0.7 * sin(x * 2.345 + z * 2.523);
      const high =
        99 +
        27 * cos(z * 0.021 + x * 0.009) +
        23 * sin(x * 0.016 - z * 0.013) +
        15 * sin(z * 0.037 + x * 0.022) +
        7 * ripple;
      const height = w * mask * high - 4;
      verts.push(x, height, z);
      c.copy(green)
        .lerp(
          gold,
          clamp(0.47 + 0.23 * ripple + 0.22 * cos(z * 0.05 + x * 0.024), 0, 1),
        )
        .lerp(up, w * 0.42);
      colors.push(c.r, c.g, c.b);
      if (i && j && edge > -42 && inland > -35) {
        const d = j * (nx + 1) + i,
          a = d - nx - 1;
        tri.push(a - 1, d - 1, d, a - 1, d, a);
      }
    }
  }
  g.setIndex(tri);
  g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grain = U.grain;
    shader.vertexShader =
      "varying vec3 rimP;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n rimP=position;",
      );
    shader.fragmentShader =
      "uniform sampler2D grain; varying vec3 rimP;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
       #include <color_fragment>
       vec2 p=rimP.xz+rimP.y*.32;
       float treetops=texture2D(grain,p*.0023).r*.52+texture2D(grain,p*.00044).g*.29+texture2D(grain,p*.009).r*.19;
       diffuseColor.rgb*=.37+1.12*treetops;
     `,
      );
  };
  const rim = new T.Mesh(g, mat);
  rim.name = "远岸山林";
  S.scene.add(rim);
}

export function city() {
  district();
  streets();
  breakwater();
  bridge();
  setupWardens();
  S.trees = S.trees.filter(
    (t) =>
      !S.wardens.some(
        (w) =>
          Math.abs(t.z - w.group.position.z) < 13 &&
          Math.abs(t.x - w.group.position.x) < 8,
      ),
  );
  traffic();
  setupBridgeTraffic();
  vegetation();
  refreshShadows();
  foothills();
}
// Both the post and its flag rotate about the same kerb anchor. Ground
// contact damps angular velocity without replacing the mesh.
function poleFrame() {
  for (const p of S.poles) {
    if (!p.moving || p.consumed) continue;
    p.velocity += (Math.sin(p.tilt) * 2.12 - p.velocity * 0.24) * S.dt;
    p.tilt += p.velocity * S.dt;
    const a = clamp(p.tilt, 0, 1.53);
    const sn = Math.sin(a),
      cs = Math.cos(a);
    const x = Math.sin(p.fall),
      z = Math.cos(p.fall);
    function rotate(m, source, begin, end) {
      const attr = m.geometry.attributes.position;
      for (let j = begin; j < end; j++) {
        const dx = source[j * 3] - p.x,
          y = source[j * 3 + 1] - 0.14,
          dz = source[j * 3 + 2] - p.z;
        const u = x * dx + z * dz;
        const k = y * sn + u * (cs - 1);
        attr.setXYZ(
          j,
          p.x + dx + k * x,
          Math.max(0.09, 0.14 + y * cs - u * sn),
          p.z + dz + k * z,
        );
      }
      attr.needsUpdate = true;
    }
    rotate(S.postMesh, S.postSource, p.base, p.end);
    if (p.flag !== undefined)
      rotate(S.flagMesh, S.flagSource, p.flag, p.flag + 32);
    if (p.tilt >= 1.53) {
      p.tilt = 1.53;
      if (p.velocity > 0.43)
        S.playSound?.("steel", V(p.x + 8 * x, 0.28, p.z + 8 * z), 0.66);
      p.velocity *= -0.17;
      if (Math.abs(p.velocity) < 0.14) p.moving = false;
    }
    S.shadows = true;
  }
}
export function living() {
  poleFrame();

  bridgeTraffic(S.dt);
  let { time, dt, cloud, day, treeMesh: m } = S;
  if (Math.abs(S.lastYaw - S.yaw) > 0.021 || S.treeDirty) {
    let i = 0,
      falling = false;
    for (const t of S.trees) {
      if (t.consumed) continue;
      if (t.dead && t.tilt < 1.508) {
        t.bend += dt * (1.9 + Math.sin(t.tilt) * 2.71);
        const before = t.tilt;
        t.tilt = Math.min(1.508, t.tilt + dt * t.bend);
        if (before < 1.38 && t.tilt >= 1.38) S.treeContact?.(t);
        if (t.tilt >= 1.508 && t.h > 3.1)
          S.playSound?.(
            "bough",
            V(
              t.x + 0.68 * t.h * Math.sin(t.fall),
              t.y + 0.4,
              t.z + 0.68 * t.h * Math.cos(t.fall),
            ),
            clamp(t.h * 0.042, 0.14, 0.53),
          );
        falling = true;
      }
      temp.position.set(t.x, t.y, t.z);
      if (t.dead) temp.rotation.set(t.tilt, t.fall, 0, "YXZ");
      else temp.rotation.set(0, -S.yaw, 0, "YXZ");
      temp.scale.set(t.h * [1.21, 0.962, 1.017, 1.38][t.type], t.h, 1);
      temp.updateMatrix();
      temp.matrix.elements[3] = t.type;
      m.setMatrixAt(i++, temp.matrix);
    }
    m.count = i;
    m.instanceMatrix.needsUpdate = true;
    S.lastYaw = S.yaw;
    S.treeDirty = falling;
  }
  S.bridgeEnamel.emissiveIntensity = day * (1 - cloud * 0.83);
  m.material.color.setScalar((0.98 - cloud * 0.5) * day + S.flash);
  temp.scale.setScalar(1);
  const obstacles = [...S.actors, ...(S.rests || [])].filter(
    (a) => a.pos.y < 2.8 && a.size.length() > 2.2 && !a.data?.sheet,
  );
  for (const t of S.trees)
    if (!t.consumed && t.dead && t.tilt > 1.3 && t.h > 5)
      obstacles.push({
        pos: V(
          t.x + Math.sin(t.fall) * t.h * 0.61,
          0,
          t.z + Math.cos(t.fall) * t.h * 0.61,
        ),
        size: V(3, 1, 3),
      });
  for (const p of S.poles)
    if (!p.consumed && p.wrecked && p.tilt > 1.34)
      obstacles.push({
        pos: V(p.x + Math.sin(p.fall) * 5, 0, p.z + Math.cos(p.fall) * 5),
        size: V(4, 1, 3),
      });
  const column = S.operations.find((ev) => ev.kind === "landing");
  const heavyTraffic = column
    ? column.armor.filter((a) => a.onRoad && a.mesh.visible && !a.wreck)
    : [];
  for (const w of S.wrecks) if (w.road) heavyTraffic.push(w);
  obstacles.push(...heavyTraffic);
  S.roadObstacles = obstacles;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.disabled) {
      temp.scale.setScalar(0);
      temp.updateMatrix();
      S.cars.setMatrixAt(i, temp.matrix);
      temp.scale.setScalar(1);
      continue;
    }
    c.depth = roadDepth(S.carX(c), c.z);
    const flood = clamp(c.depth / 0.177, 0, 1);
    const blocked = obstacles.some((a) => {
      const dz = (c.z - a.pos.z) * c.s;
      return (
        dz > 0 &&
        dz < 13 + S.wet * 5 + flood * 6 &&
        Math.abs(S.carX(c) - a.pos.x) < 1.17 + a.size.x * 0.37
      );
    });
    const waiting = cars.some(
      (other) =>
        other !== c &&
        !other.disabled &&
        other.x === c.x &&
        (c.z - other.z) * c.s > 0 &&
        (c.z - other.z) * c.s < 6.45 + flood * 2.7,
    );
    // Let ordinary traffic clear a landing ramp before the convoy merges.
    // Compare lane offsets, as the boulevard curves around the whole bay.
    let clearance = Infinity;
    if (column && c.x > 9) {
      for (const car of column.convoy) {
        if (car.wreck) continue;
        const age = column.time - car.ship.start;
        if (car.seat === 1 && age > 4.3 && car.distance < 44) {
          const before = c.z - car.ship.z - 10;
          if (before >= 0) clearance = Math.min(clearance, before);
        }
        if (car.onRoad && c.z > car.pos.z)
          clearance = Math.min(clearance, c.z - car.pos.z - 8);
      }
    }
    for (const car of heavyTraffic) {
      const lateral = car.pos.x - road(car.pos.z);
      if (Math.abs(lateral - c.x) > 3.12) continue;
      const dz = (c.z - car.pos.z) * c.s;
      if (dz > 0) clearance = Math.min(clearance, dz - 7.85);
    }
    c.brake = clamp(
      (c.brake ?? 1) + dt * (blocked || waiting || clearance < 4 ? -2.8 : 1.04),
      0,
      1,
    );
    c.braking = waiting || blocked || clearance < 4;
    c.actualSpeed = c.v * (1 - S.rain * 0.31) * (1 - 0.59 * flood) * c.brake;
    if (Number.isFinite(clearance))
      c.actualSpeed = Math.min(
        c.actualSpeed,
        Math.max(0, clearance) / Math.max(0.0001, dt),
      );
    c.z -= dt * c.actualSpeed * c.s;
    if (c.z > 329) c.z = -650;
    if (c.z < -650) c.z = 329;
    temp.position.set(road(c.z) + c.x, 0.029, c.z);
    temp.rotation.set(
      0,
      Math.atan(0.00102 * (c.z + 58)) + (c.s === -1 ? PI : 0),
      0,
    );
    temp.updateMatrix();
    S.cars.setMatrixAt(i, temp.matrix);
  }
  S.cars.instanceMatrix.needsUpdate = true;
  for (let b of boats) {
    if (b.consumed) continue;
    const p = b.m.position;
    b.pitchV += dt * (-10 * b.pitch - 3.1 * b.pitchV);
    b.pitch += b.pitchV * dt;
    p.addScaledVector(b.drift, dt);
    b.drift.multiplyScalar(Math.exp(-dt * 1.12));
    const yaw0 = b.m.rotation.y;
    const cross = Math.sin(yaw0) * S.windV.x + Math.cos(yaw0) * S.windV.z;
    b.drift.addScaledVector(S.windV, dt * 0.033);
    b.heel = mix(b.heel || 0, 0.00287 * cross, 1 - Math.exp(-dt * 1.3));
    b.through =
      b.speed *
      clamp(
        1 +
          0.011 * (S.windV.x * Math.cos(yaw0) - S.windV.z * Math.sin(yaw0)) -
          0.19 * S.squall,
        0.32,
        1.3,
      );
    p.x += dt * b.through * Math.cos(yaw0);
    if (p.x < coast(p.z) + 5) {
      p.x = coast(p.z) + 5;
      b.drift.x = Math.abs(b.drift.x) * 0.38;
    }
    p.z -= Math.sin(b.m.rotation.y) * dt * b.through;
    if (p.x > 790) {
      p.x = coast(b.z) + 48;
      p.z = b.z;
    }
    const dist = Math.hypot(p.x - reef.x, p.z - reef.z);
    if (dist < reef.r + 13) {
      const sign = p.z < reef.z ? -1 : 1;
      p.z = reef.z + sign * Math.sqrt((reef.r + 13) ** 2 - (p.x - reef.x) ** 2);
    }
    const yaw = b.m.rotation.y,
      dx = Math.cos(yaw),
      dz = -Math.sin(yaw);
    const sample = (along, across) =>
      waterHeight(
        p.x + along * dx - across * dz,
        p.z + along * dz + across * dx,
      );
    p.y = sample(0, 0);
    const pitch = Math.atan2(sample(3.75, 0) - sample(-3.75, 0), 7.5);
    const roll = Math.atan2(sample(0, -1.43) - sample(0, 1.43), 2.86);
    const response = 1 - Math.exp(-dt * 5.7);
    b.seaPitch = mix(b.seaPitch ?? 0, pitch, response);
    b.seaRoll = mix(b.seaRoll ?? 0, roll, response);
    b.m.rotation.set(
      b.seaRoll +
        b.heel +
        Math.sin(time * 1.83 + b.x) * (0.012 + S.gust * 0.0007),
      yaw,
      b.pitch + b.seaPitch,
      "YXZ",
    );
  }
}
