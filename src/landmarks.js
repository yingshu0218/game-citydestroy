// Local-space architecture. Every roof rib, finial, clock face and column
// is batched into the same surface as the building that supports it.
import { T, S, U, V, PI, Batch, clamp, reef } from "./core.js";
const TAU = 2 * PI,
  cream = 0xffedca,
  ivory = 0xfff9e7,
  brick = 0xab4937,
  dark = 0x382c2c,
  ochre = 0xc17756,
  jade = 0x40766d,
  gold = 0xf1b158,
  granite = 0x897f70,
  panes = 0x294455,
  charcoal = 0x38404b,
  red = 0xdb3626;
const radial = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
function ring(g, y, r, Y, R, color, n = 28, phase = 0, tile = -1) {
  for (let i = 0; i < n; i++) {
    const a = phase + (TAU * i) / n,
      b = phase + (TAU * (i + 1)) / n;
    g.face(
      radial(a, r, y),
      radial(b, r, y),
      radial(b, R, Y),
      R ? radial(a, R, Y) : null,
      color,
      tile,
    );
  }
}
function drum(g, y, h, r, col, n = 28, phase = 0, tile = -1) {
  ring(g, y, r, y + h, r, col, n, phase, tile);
  ring(g, y + h, r, y + h, 0, col, n, phase);
}
function band(g, y, h, r, col, n = 28, phase = 0) {
  drum(g, y, h, r, col, n, phase);
  ring(g, y, 0, y, r, col, n, phase);
}
function rim(g, y, r, t, col, n = 28, phase = 0) {
  for (let i = 0; i < n; i++)
    g.line(
      radial(phase + (TAU * i) / n, r, y),
      radial(phase + (TAU * (i + 1)) / n, r, y),
      t,
      col,
    );
}
function around(g, n, r, fn) {
  const { tx, ty, tz } = g;
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n;
    g.base(tx + r * Math.sin(a), ty, tz + r * Math.cos(a), a);
    fn(i);
  }
  g.base(tx, ty, tz);
}
function rails(g, y, r, h, count, paint = charcoal) {
  for (let j = 0; j < count; j++) {
    const a = (j * TAU) / count;
    g.line(radial(a, r, y), radial(a, r, y + h), 0.092, paint);
  }
  rim(g, y + h, r, 0.12, paint, count);
  rim(g, y + h * 0.48, r, 0.064, paint, count);
}
function arch(g, x, y, z, w, h, c) {
  const r = w / 2,
    plane = (u, v) => [x + Math.sin(u) * v, y + h - r + Math.cos(u) * v, z];
  g.box(x, y + (h - r) * 0.5, z - 0.047, w, h - r, 0.1, panes);
  for (let i = 0; i < 10; i++) {
    const a = PI * (i / 10 - 0.5),
      b = a + PI * 0.1;
    g.face(plane(0, 0), plane(b, r), plane(a, r), null, panes);
    g.face(
      plane(a, r),
      plane(b, r),
      plane(b, r + 0.195),
      plane(a, r + 0.195),
      c,
    );
  }
  for (const j of [-1, 1])
    g.box(x + (r + 0.1) * j, y + (h - r) * 0.5, z, 0.2, h - r, 0.16, c);
  g.box(x, y + 0.65 * h, z + 0.02, w, 0.085, 0.09, c);
  g.box(x, y + h * 0.5, z + 0.03, 0.085, h, 0.086, c);
  g.box(x, y, z, w + 0.56, 0.18, 0.4, c);
}
function hall(g) {
  // A coastal concert hall, with terracotta masonry, stone porticos and
  // a ribbed, eight-window rotunda inspired by the old harbour residences.
  g.box(0, 0.43, 0, 34, 0.86, 34, granite);
  g.box(0, 1.1, 0, 32.3, 0.52, 32.3, cream);
  g.box(0, 7.86, 0, 26.8, 13.28, 26.8, brick);
  for (const h of [1.47, 7.78, 14.2]) {
    g.box(0, h, 0, 30.95, 0.42, 30.95, cream);
    g.box(0, h + 0.29, 0, 30.29, 0.17, 30.29, ochre);
  }
  around(g, 4, 13.5, () => {
    for (let k = -3; k <= 3; k++) {
      for (let j = 0; j < 2; j++)
        arch(
          g,
          k * 3.72,
          2 + j * 6.27,
          0.025,
          k === 0 ? 2.52 : 1.85,
          4.85,
          cream,
        );
    }
    for (let k = 0; k < 8; k++) {
      const x = (k - 3.5) * 3.73;
      g.box(x, 7.96, 1.32, 0.58, 12.65, 0.64, ivory);
      for (const y of [1.9, 7.44, 8.3, 13.76])
        g.box(x, y, 1.32, 0.88, 0.48, 0.86, cream);
    }
    for (let j = 0; j < 34; j++)
      g.box((j - 16.5) * 0.83, 8.67, 1.68, 0.16, 1.39, 0.17, cream);
    g.box(0, 9.36, 1.68, 28.5, 0.19, 0.23, cream);
    for (let j = 0; j < 6; j++)
      g.box(0, 0.145 + j * 0.27, 3.76 - j * 0.41, 8.45, 0.29, 1.12, cream);
    g.face([-6, 14.42, 1.8], [6, 14.42, 1.8], [0, 17.37, 1.8], null, brick);
    for (const j of [-1, 1])
      g.line([6.2 * j, 14.46, 1.8], [0, 17.54, 1.8], 0.41, ivory);
    g.box(0, 15.46, 1.82, 1.5, 0.96, 0.13, cream);
  });
  ring(g, 14.5, 20.15, 17, 12.7, 0x9c3526, 4, PI / 4);
  drum(g, 14.44, 3.5, 11.96, cream, 8, PI / 8);
  drum(g, 17.66, 4.56, 10.53, ochre, 8, PI / 8);
  around(g, 8, 9.84, () => {
    for (const i of [-1, 0, 1])
      arch(g, i * 2.19, 18.09, 0.02, 1.21, 3.24, cream);
    for (const i of [-1, 1]) g.box(i * 3.83, 20.02, 0, 0.53, 4.21, 0.61, ivory);
  });
  for (const [y, r] of [
    [17.44, 11.84],
    [17.91, 11.2],
    [21.78, 11.24],
    [22.29, 11.69],
  ])
    band(g, y, 0.34, r, cream, 8, PI / 8);
  const co = (i, a) =>
    radial(
      a,
      11.13 * Math.cos((i * 1.44) / 10),
      22.59 + 10.46 * Math.sin((i * 1.44) / 10),
    );
  for (let i = 0; i < 10; i++) {
    for (let k = 0; k < 32; k++) {
      const a = (k * TAU) / 32,
        b = ((k + 1) * TAU) / 32;
      g.face(
        co(i, a),
        co(i, b),
        co(i + 1, b),
        co(i + 1, a),
        k % 2 ? 0xba4225 : 0xc64528,
      );
      if (!(k % 2)) g.line(co(i, a), co(i + 1, a), 0.23, 0xee9460);
    }
    if (i % 2 === 1) rim(g, co(i, 0)[1], co(i, 0)[2], 0.083, 0x853420, 32);
  }
  drum(g, 32.71, 1.76, 1.6, panes, 12);
  rim(g, 32.84, 1.78, 0.35, cream, 12);
  around(g, 8, 1.57, () => g.box(0, 33.69, 0, 0.15, 1.59, 0.15, cream));
  ring(g, 34.42, 2.02, 35.86, 0.19, brick, 12);
  drum(g, 35.8, 1.43, 0.147, gold, 8);
}
function beacon(g) {
  drum(g, 0.04, 2.46, 6.85, 0xa9a292);
  band(g, 2.32, 0.53, 6.96, cream);
  for (let i = 0; i < 5; i++) {
    let y = 2.83 + 6.19 * i,
      r = 5.42 - i * 0.46;
    ring(g, y, r, y + 6.19, r - 0.46, i % 2 ? red : ivory);
    rim(g, y + 0.07, r, 0.091, i % 2 ? 0xb93e36 : 0xb4a899);
    around(g, 4, r - 0.16, () => {
      g.box(0, y + 2.73, 0, 0.96, 1.94, 0.34, 0x56606a);
      g.box(0, y + 2.72, 0.18, 0.69, 1.55, 0.053, 0x1c3241);
      g.box(0, y + 1.78, 0, 1.18, 0.146, 0.49, cream);
    });
  }
  ring(g, 33.69, 3.12, 34.84, 4.27, ivory);
  band(g, 34.82, 0.68, 4.66, red);
  rails(g, 35.5, 4.45, 1.38, 28);
  drum(g, 35.43, 2.56, 2.91, ivory);
  band(g, 37.78, 0.55, 3.82, charcoal);
  rails(g, 38.24, 3.72, 1.03, 24);
  drum(g, 38.25, 3.56, 2.52, 0xffe9ae, 16, 0, 12);
  around(g, 16, 2.57, () => g.box(0, 40, 0, 0.133, 3.69, 0.15, charcoal));
  for (let i = 0; i < 3; i++)
    rim(g, 38.49 + i * 1.56, 2.57, 0.12, charcoal, 16);
  band(g, 41.76, 0.41, 3.53, charcoal);
  ring(g, 42, 3.42, 43.66, 0.31, red);
  drum(g, 43.58, 2.96, 0.114, charcoal, 8);
  drum(g, 44.01, 0.51, 0.43, gold, 12);
}
function clocktower(g) {
  g.box(0, 0.48, 0, 16, 0.96, 16, granite);
  g.box(0, 5.46, 0, 14.1, 9.76, 14.1, brick);
  for (const h of [1.1, 9.82, 10.34]) g.box(0, h, 0, 14.83, 0.42, 14.83, cream);
  around(g, 4, 7.11, () => {
    for (let i = -1; i <= 1; i++)
      arch(g, i * 4.31, 1.42, 0.05, 2.89, 6.87, cream);
    for (const i of [-1, 1])
      g.box(i * 6.67, 5.28, 0.14, 0.7, 8.52, 0.76, ivory);
  });
  ring(g, 10.5, 10.39, 12.13, 6.43, jade, 4, PI / 4);
  g.box(0, 19.64, 0, 9.4, 15.49, 9.4, ochre);
  for (const h of [12.16, 19.67, 20.21, 26.74, 27.23])
    g.box(0, h, 0, 10.43, 0.42, 10.43, cream);
  around(g, 4, 4.76, () => {
    for (let i = -1; i <= 1; i++) arch(g, i * 2.1, 13.02, 0, 1.27, 5.1, ivory);
    for (const i of [-1, 1]) {
      g.box(i * 4.17, 19.59, 0.05, 0.85, 14.62, 0.74, ivory);
      for (let j = 0; j < 6; j++)
        g.box(i * 4.18, 13.2 + j, 0.04, 1, 0.22, 0.92, cream);
    }
    g.face(
      [-3.06, 20.51, 0.19],
      [3.06, 20.51, 0.19],
      [3.06, 26.63, 0.19],
      [-3.06, 26.63, 0.19],
      ivory,
      11,
    );
  });
  ring(g, 27.44, 7.62, 29.39, 5.37, 0x3b827a, 4, PI / 4);
  g.box(0, 30.56, 0, 7.41, 2.85, 7.41, panes);
  around(g, 4, 3.76, () => {
    for (let i = -2; i <= 2; i++)
      g.box(i * 1.69, 30.51, 0, 0.28, 2.91, 0.28, cream);
  });
  g.box(0, 32, 0, 8.6, 0.47, 8.6, cream);
  ring(g, 32.18, 6.21, 33.67, 4.34, jade, 4, PI / 4);
  ring(g, 33.67, 4.34, 37.3, 0.68, jade, 4, PI / 4);
  for (let i = 0; i < 4; i++)
    g.line(
      radial(i * PI * 0.5 + PI / 4, 4.34, 33.67),
      radial(i * PI * 0.5 + PI / 4, 0.68, 37.32),
      0.23,
      gold,
    );
  drum(g, 37.24, 2.55, 0.125, gold, 10);
  drum(g, 37.25, 0.88, 0.61, gold, 12);
}
function pagoda(g) {
  const n = 8,
    a0 = PI / n;
  for (let i = 0; i < 3; i++)
    drum(g, i * 0.55, 0.56, 10.54 - i * 0.84, 0xd3c8b4, n, a0);
  for (let tier = 0; tier < 5; tier++) {
    const base = 1.64 + tier * 7.4,
      r = 6.6 - tier * 0.52;
    drum(g, base, 7.5, r, brick, n, a0);
    band(g, base, 0.43, r + 1.31, cream, n, a0);
    around(g, 8, r * 0.928, () => {
      g.box(0, base + 2.79, 0, 1.88, 4.68, 0.15, dark);
      for (const i of [-1, 1])
        g.box(i * 0.96, base + 2.79, 0.12, 0.15, 4.84, 0.14, gold);
      for (let i = 0; i < 5; i++)
        g.box((i - 2) * 0.33, base + 3.5, 0.14, 0.083, 2.92, 0.13, brick);
    });
    for (let i = 0; i < 8; i++) {
      const a = a0 + (i * TAU) / 8,
        next = a + TAU / 8;
      const col = radial(a, r + 0.49, base + 0.29);
      g.line(col, radial(a, r + 0.49, base + 5.19), 0.49, 0x932c23);
      g.line(
        radial(a, r + 0.52, base + 4.18),
        radial(a, r + 2.21, base + 5.24),
        0.38,
        cream,
      );
      const tip = radial(a, r + 3.93, base + 6.73);
      const eave = (u, t) => {
        const x = radial(a, r + 3.32, 0),
          z = radial(next, r + 3.32, 0);
        const lift = Math.pow(Math.abs(2 * u - 1), 3.2);
        const f = (1 - t * 0.446) * (1 + 0.046 * lift);
        return [
          (x[0] * (1 - u) + z[0] * u) * f,
          base + 4.88 + t * t * 2.46 + 0.99 * lift * (1 - t),
          (x[2] * (1 - u) + z[2] * u) * f,
        ];
      };
      for (let j = 0; j < 7; j++) {
        let u = j / 7,
          v = (j + 1) / 7;
        for (let k = 0; k < 3; k++) {
          let t = k / 3,
            s = (k + 1) / 3;
          const p = eave(u, t),
            q = eave(v, t),
            d = eave(u, s),
            c = eave(v, s);
          g.face(p, q, c, d, j % 2 ? 0x364c50 : 0x365e60);
          if (j % 2 === 0) g.line(p, d, 0.085, 0x73918c);
        }
        g.line(eave(u, 0), eave(v, 0), 0.21, gold);
      }
      g.line(eave(0, 0), tip, 0.19, gold);
      g.line(eave(0, 0), radial(a, r + 3.32, base + 5.01), 0.115, gold);
      g.line(
        radial(a, r + 3.32, base + 5.04),
        radial(a, r + 3.32, base + 4.69),
        0.33,
        red,
      );
    }
    rim(g, base + 1.58, r + 1.14, 0.22, cream, n, a0);
    around(g, 32, r + 0.82, () =>
      g.box(0, base + 0.99, 0, 0.16, 1.14, 0.16, cream),
    );
  }
  ring(g, 38.61, 4.74, 41.47, 0.51, 0x346261, 8, a0);
  drum(g, 41.3, 6, 0.222, gold, 12);
  for (let i = 0; i < 6; i++)
    drum(g, 41.32 + 0.72 * i, 0.37, 1.5 - 0.19 * i, gold, 12);
}
export const landmarks = [
  {
    style: "clock",
    name: "白鹭钟楼",
    x: -49,
    z: 6,
    w: 16,
    d: 16,
    h: 39.8,
    draw: clocktower,
    view: [-8, 24, 51, -0.733, -0.063],
  },
  {
    style: "hall",
    name: "红顶音乐厅",
    x: -56.9,
    z: -150,
    w: 34,
    d: 34,
    h: 37.24,
    draw: hall,
    view: [-3, 29, -94, -0.767, -0.154],
  },
  {
    style: "pagoda",
    name: "南音塔",
    x: -30,
    z: -258,
    w: 21.5,
    d: 21.5,
    h: 47.3,
    draw: pagoda,
    view: [17, 30, -203, -0.709, -0.115],
  },
  {
    style: "beacon",
    name: "鹭湾灯塔",
    x: reef.x,
    z: reef.z,
    w: 14,
    d: 14,
    h: 46.6,
    draw: beacon,
    view: [reef.x + 58, 28, reef.z + 65, -0.729, -0.025],
  },
];

// Height functions keep the structural graph and the original roofline in
// agreement under the lantern, the narrow spires and the recessed galleries.
export function roofline(b, x, z) {
  const a = Math.max(Math.abs(x), Math.abs(z)),
    r = Math.hypot(x, z);
  switch (b.style) {
    case "hall":
      if (r < 1.72) return 36.5;
      if (r < 11.18)
        return 22.57 + 10.5 * Math.sqrt(Math.max(0, 1 - (r / 11.18) ** 2));
      return a < 14.4 ? 16 : a < 15.5 ? 14.5 : 0.9;
    case "beacon":
      if (r < 2.7) return 44;
      if (r < 3.82) return 38.2;
      if (r < 4.64) return 35.43;
      return Math.max(2.8, 2.83 + (6.19 * (5.42 - r)) / 0.46);
    case "clock":
      if (a < 3.25) return 37.2 - a;
      return a < 4 ? 32.13 : a < 5.11 ? 27.62 : a < 7.5 ? 10.45 : 1.05;
    case "pagoda":
      if (r < 1.1) return 47;
      if (r < 4.42) return 41.3 - r * 0.6;
      for (let l = 4; l >= 0; l--)
        if (r < 9.7 - l * 0.52) return 7.26 + 7.4 * l;
      return 1.4;
  }
  return b.h;
}
export function breakwater() {
  const g = new Batch().base(reef.x, 0, reef.z);
  ring(g, -4, 16.7, -0.48, 12.3, granite, 24);
  drum(g, -0.55, 0.61, 12.25, 0xb9afa1, 24);
  rim(g, -0.02, 12.05, 0.36, cream, 24);
  for (let i = 0; i < 49; i++) {
    const a = i * 2.4,
      r = 12.6 + 1.14 * Math.sin(i * 1.3);
    g.base(
      reef.x + Math.sin(a) * r,
      -1.88,
      reef.z + Math.cos(a) * r,
      a + Math.cos(i),
    );
    g.box(
      0,
      0,
      0,
      2.95,
      2.94 + 0.44 * Math.sin(i),
      3.7,
      [0x70665a, 0x555357, 0x837565][i % 3],
    );
  }
  g.mesh();
}
