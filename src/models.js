// Details share the same batch and UVs as the building envelope. Stable IDs
// are important since blocks are re-batched on every change in support.
const stone = 0xeedbc1,
  porcelain = 0xf6f1e5,
  bronze = 0x59483f,
  glass = 0x395b69;
export function design(b) {
  const n = ((b.index * 163 + 17) * 3049) % 823;
  return b.tower
    ? "sail"
    : b.villa
      ? ["arcade", "garden", "terrace", "gable", "veranda"][n % 5]
      : b.tile === 0
        ? "glass"
        : ["gallery", "fluted", "hotel", "cascade", "brick", "office"][n % 6];
}
export function residence(g, b) {
  const { w, d, h, style, index } = b,
    x = w / 2,
    z = d / 2;
  const clay = [0xb44832, 0xc9684d, 0x923622, 0x974531][index % 4];
  const awning = [0xc45142, 0x2d6865, 0xb9823f, 0x496b7f][index % 4];
  const e = h / 3;
  if (style === "arcade" || style === "veranda") {
    const H = style === "arcade" ? e * 1.04 : e * 1.86;
    const px = x + 1.81;
    const thick = style === "arcade" ? 0.54 : 0.32;
    for (let i = 0; i < 5; i++) {
      const dz = (i - 2) * d * 0.237;
      g.box(px, H / 2, dz, thick, H, thick, porcelain);
      g.box(px, 0.35, dz, thick + 0.15, 0.68, thick + 0.15, 0x9a9284);
      g.box(px, H - 0.33, dz, thick + 0.23, 0.44, thick + 0.26, stone);
      if (i < 4 && style === "arcade") {
        const span = d * 0.237;
        for (let j = 0; j < 6; j++) {
          const a = (Math.PI * j) / 6,
            b = (Math.PI * (j + 1)) / 6;
          const za = dz + span * (0.5 - 0.5 * Math.cos(a)),
            zb = dz + span * (0.5 - 0.5 * Math.cos(b));
          g.face(
            [px + 0.25, H - 0.93 + 0.84 * Math.sin(a), za],
            [px + 0.25, H - 0.93 + 0.84 * Math.sin(b), zb],
            [px + 0.25, H, zb],
            [px + 0.25, H, za],
            stone,
          );
        }
      }
    }
    g.box(x + 0.96, H + 0.05, 0, 2.52, 0.34, d + 0.66, porcelain);
    g.box(px + 0.35, H + 0.27, 0, 0.19, 0.23, d + 0.4, clay);
    g.box(px, H + 0.77, 0, 0.105, 0.85, d - 0.25, 0x857a66);
    g.box(px, H + 1.23, 0, 0.21, 0.115, d - 0.15, stone);
    if (style === "arcade") {
      g.box(x + 0.09, H - 0.51, 0.2, 0.24, 0.68, d * 0.74, awning);
      g.box(0, h + 0.66, 0, w + 0.34, 1.32, d + 0.34, stone);
      g.box(0, h + 1.31, 0, w + 0.68, 0.21, d + 0.64, porcelain);
      g.box(x - 0.04, h + 1.69, 0, 0.43, 0.81, d * 0.46, stone);
      g.box(x - 0.04, h + 2.18, 0, 0.55, 0.18, d * 0.51, clay);
      g.box(
        -1.5,
        h + 1.46,
        0,
        w * 0.45,
        1.95,
        d * 0.51,
        0xd1c2a9,
        b.tile,
        0.2,
        0.44,
      );
      g.box(-1.5, h + 2.53, 0, w * 0.48, 0.18, d * 0.54, clay);
    }
  } else if (style === "gable") {
    // Raised ends of Minnan ridge tiles.
    const tip = Math.max(0.31, x + 0.71 - (z + 0.71) * 0.72),
      ridge = h + b.roof + 0.46;
    for (const s of [-1, 1]) {
      g.line(
        [s * tip, ridge, 0],
        [s * (x - 0.87), ridge + 0.48, 0],
        0.26,
        clay,
      );
      g.line(
        [s * (x - 0.87), ridge + 0.48, 0],
        [s * (x + 0.47), ridge + 1.27, 0],
        0.19,
        clay,
      );
      g.line(
        [s * (x + 0.5), h + 0.62, z + 0.41],
        [s * (x - 0.87), ridge + 0.43, 0],
        0.29,
        porcelain,
      );
      g.line(
        [s * (x + 0.5), h + 0.62, -z - 0.41],
        [s * (x - 0.87), ridge + 0.43, 0],
        0.29,
        porcelain,
      );
    }
  } else if (style === "terrace") {
    g.box(0, h + 0.44, 0, w + 0.44, 0.92, d + 0.34, porcelain);
    g.box(0, h + 0.91, 0, w + 0.48, 0.12, d + 0.43, 0xa26b54);
    g.box(0, h + 1, 0, w - 0.56, 0.1, d - 0.61, 0xa79c87);
    g.box(
      -w * 0.19,
      h + 1.91,
      -d * 0.13,
      w * 0.45,
      2.15,
      d * 0.36,
      stone,
      b.tile,
      0.26,
      0.56,
    );
    g.box(-w * 0.19, h + 3.06, -d * 0.13, w * 0.5, 0.16, d * 0.41, clay);
    for (let s of [-1, 1])
      g.box(x * 0.58, h + 1.31, s * 1.78, 2.5, 0.51, 3.3, 0x52667c);
  } else {
    g.box(-x * 0.49, h + 1.36, -1, 1.05, 3.4, 1.33, clay);
    g.box(-x * 0.49, h + 3.09, -1, 1.34, 0.23, 1.58, stone);
    g.box(x + 0.62, e + 0.08, 0, 1.5, 0.22, d * 0.51, porcelain);
    g.box(x + 1.28, e + 0.57, 0, 0.094, 0.86, d * 0.51, 0x636e6f);
    g.box(x + 1.28, e + 1.03, 0, 0.17, 0.1, d * 0.51, stone);
  }
  g.box(0, 0.15, z + 0.83, w * 0.31, 0.25, 1.68, 0x94897c);
  g.box(0, 0.44, z + 0.48, w * 0.29, 0.35, 1.2, 0xbab0a6);
  g.box(0, 1.64, z + 0.085, 2.04, 2.72, 0.17, bronze);
  for (const s of [-1, 1]) {
    g.box(0.48 * s, 1.97, z + 0.181, 0.72, 1.52, 0.058, glass);
    g.box(1.13 * s, 1.75, z + 0.12, 0.23, 3.31, 0.28, stone);
  }
  g.line([-1.66, 3.08, z + 0.72], [1.66, 3.08, z + 0.72], 0.25, awning);
  g.face(
    [-1.63, 3.05, z + 1.35],
    [1.63, 3.05, z + 1.35],
    [1.63, 3.51, z],
    [-1.63, 3.51, z],
    awning,
  );
  if (index % 3)
    for (const side of [-1, 1]) {
      g.box(x + 0.23, h * 0.75, d * 0.32 * side, 0.44, 0.74, 1.08, 0xe6e1d7);
      g.box(x + 0.46, h * 0.76, d * 0.32 * side, 0.06, 0.47, 0.73, 0x7d817d);
    }
}
export function highrise(g, b) {
  const { style, w, d, shellH: h, index } = b,
    x = w / 2,
    z = d / 2;
  const edge = [0xf1dfcc, 0xf0f0ef, 0xcbc8bb, 0xb7c2ce][index % 4];
  const dark = [0x545e6d, 0x71777a, 0x68605c, 0x8a533c][index % 4];
  if (style === "hotel" || style === "gallery") {
    const each = style === "gallery" ? 3.4 : 6.8;
    for (let y = each; y < h - 0.2; y += each) {
      g.box(x + 0.53, y, 0, 1.56, 0.21, d * 0.84, edge);
      g.box(x + 1.23, y + 0.61, 0, 0.09, 0.96, d * 0.84, 0x7f9da2);
      g.box(x + 1.23, y + 1.11, 0, 0.14, 0.08, d * 0.84, edge);
      if (style === "hotel")
        g.box(-w * 0.13, y, z + 0.48, w * 0.64, 0.25, 1.4, edge);
    }
    for (const s of [-1, 1])
      g.box(x + 0.64, h * 0.5, s * d * 0.415, 1.65, h, 0.35, edge);
    g.box(x + 0.91, h * 0.5, 0, 1.25, h, 0.32, edge);
  }
  if (style === "glass" || style === "fluted" || style === "brick") {
    const color =
      style === "glass" ? 0xa8c1c6 : style === "brick" ? 0xad624b : edge;
    const q = style === "fluted" ? 8 : 4;
    for (let i = 0; i <= q; i++) {
      const p = i / q - 0.5;
      g.box(x + 0.29, h / 2, p * (d - 0.25), 0.72, h + 0.34, 0.31, color);
      g.box(p * (w - 0.44), h / 2, z + 0.33, 0.34, h + 0.34, 0.79, color);
    }
    if (style === "glass")
      for (let y = 10; y < h; y += 12)
        g.box(0, y, 0, w + 0.65, 0.32, d + 0.62, 0xb9cbd0);
  }
  if (style === "cascade" || style === "office") {
    const layers = style === "cascade" ? 3 : 1;
    for (let j = 0; j < layers; j++) {
      const u = w * (0.82 - 0.18 * j),
        v = d * (0.87 - 0.21 * j),
        y = h + 3.4 + j * 6.8;
      g.box(
        -j * 1.34,
        y,
        -0.55 * j,
        u,
        6.8,
        v,
        0xe7e6df,
        style === "office" ? 0 : b.tile,
        0.333,
        1,
      );
      g.box(-j * 1.34, y + 3.4, -0.55 * j, u + 0.53, 0.48, v + 0.59, edge);
    }
    for (let y = 6.8; y < h - 1; y += 10.2)
      g.box(0, y, 0, w + 0.53, 0.67, d + 0.6, dark);
  } else {
    for (let i = 0; i < 3; i++) {
      g.box(-w * 0.12, h + 3.83, (i - 1) * 1.48, 2.44, 0.85, 1.12, 0xb4b3b0);
      g.box(-w * 0.12, h + 4.27, (i - 1) * 1.48, 1.77, 0.08, 0.82, 0x464e53);
    }
    for (const s of [-1, 1])
      g.box(0, h + 0.67, s * (z - 0.11), w, 0.76, 0.21, edge);
  }
  const cover = Math.min(11, d * 0.5);
  g.box(x + 1.1, 3.68, 0, 2.9, 0.26, cover, dark);
  for (const s of [-1, 1])
    g.box(x + 2.16, 1.85, s * (cover / 2 - 0.22), 0.29, 3.69, 0.29, edge);
}

export function radial(g, x, y, z, length, radius, color, sides = 12) {
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * i) / sides,
      b = (2 * Math.PI * (i + 1)) / sides;
    const v = (ang, sign) => [
      x + sign * length * 0.5,
      y + Math.sin(ang) * radius,
      z + Math.cos(ang) * radius,
    ];
    g.face(v(a, -1), v(b, -1), v(b, 1), v(a, 1), color);
    for (let s of [-1, 1])
      g.face([x + s * length * 0.5, y, z], v(a, s), v(b, s), null, color);
  }
}
export function carDetails(g) {
  for (const s of [1, -1]) {
    for (const j of [1, -1]) {
      radial(g, s * 0.842, 0.367, j * 1.423, 0.308, 0.36, 0x22262a, 12);
      radial(g, s * 0.998, 0.367, j * 1.423, 0.025, 0.225, 0xabb3b9, 10);
      radial(g, s * 1.018, 0.367, j * 1.423, 0.027, 0.12, 0x48515d, 6);
    }
    g.box(s * 0.964, 1.16, -0.914, 0.27, 0.12, 0.17, 0xf2f5f7);
    g.box(s * 0.937, 0.43, 0, 0.052, 0.091, 1.98, 0x4a4b4c);
    g.box(s * 0.926, 0.92, -0.04, 0.04, 0.055, 0.21, 0x747c86);
    g.box(s * 0.926, 0.92, 0.82, 0.04, 0.055, 0.21, 0x747c86);
  }
  g.box(0, 0.67, -2.165, 0.79, 0.34, 0.087, 0x282f37);
  g.box(0, 0.63, -2.222, 0.42, 0.14, 0.04, 0x3f679b);
  g.box(0, 0.598, 2.222, 0.42, 0.13, 0.04, 0x426198);
}
export function hull(g, id) {
  const paint = [0x1d5266, 0x235577, 0xc45344, 0x458886][id % 4];
  const stations = [
    [-5.34, 1.19],
    [-3.4, 1.56],
    [0.74, 1.63],
    [3.1, 1.13],
    [5.53, 0.036],
  ];
  const pt = ([x, z], s, l) => [
    x * (0.96 + l * 0.04),
    -0.52 + l * 2.03 + (x > 3 ? 0.21 : 0),
    s * z * (0.6 + l * 0.4),
  ];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i],
      b = stations[i + 1];
    g.face(pt(a, -1, 1), pt(a, 1, 1), pt(b, 1, 1), pt(b, -1, 1), 0xd6c6ab);
    for (const s of [-1, 1]) {
      for (const [lo, hi, col] of [
        [0, 0.5, paint],
        [0.5, 0.82, porcelain],
        [0.82, 0.91, paint],
        [0.91, 1, 0xe2e4da],
      ])
        g.face(pt(a, s, lo), pt(a, s, hi), pt(b, s, hi), pt(b, s, lo), col);
      g.line(pt(a, s, 1), pt(b, s, 1), 0.093, porcelain);
      const rail = (u) => [u[0], u[1] + 0.62, u[2]];
      g.line(rail(pt(a, s, 1)), rail(pt(b, s, 1)), 0.039, porcelain);
      g.line(pt(a, s, 1), rail(pt(a, s, 1)), 0.046, porcelain);
    }
  }
  const a = stations[0];
  g.face(pt(a, -1, 0), pt(a, -1, 1), pt(a, 1, 1), pt(a, 1, 0), paint);
  g.box(-0.55, 1.94, 0, 5.23, 0.87, 2.16, porcelain);
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++)
      g.box(i * 1.12 - 2.27, 1.98, s * 1.091, 0.94, 0.46, 0.046, glass);
  g.box(-0.61, 2.46, 0, 5.54, 0.18, 2.41, porcelain);
  if (id % 3 === 2) {
    g.box(0.24, 2.97, 0, 2.92, 0.93, 2.04, glass);
    g.box(0.18, 3.5, 0, 3.17, 0.16, 2.28, porcelain);
    g.box(0.11, 4.19, 0, 0.12, 1.31, 0.1, bronze);
    g.box(0.11, 4.79, 0, 1.49, 0.18, 0.19, porcelain);
  } else
    for (const s of [-1, 1])
      g.line([0, 13.7, 0], [s * 4.68, 1.55, 0], 0.047, 0xeddfc0);
}
